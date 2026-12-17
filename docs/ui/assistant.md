# Spec: the Assistant page

The chat page of the admin UI, where a language model the admin configured works on the Instance's Plugins. Decided by [ADR-0081](../adr/0081-an-assistant-in-the-admin-ui-works-on-plugins-through-a-provider-the-admin-configures.md); the vocabulary is the **Assistant** entry of [`CONTEXT.md`](../../CONTEXT.md). Read [README.md](./README.md) first; its shared patterns apply here and are not repeated. The provider is set up in Instance Settings ([instance.md, "Assistant"](./instance.md#assistant)).

- **Reference.** [An Assistant in the admin UI works on Plugins through a provider the admin configures](https://github.com/usetrmnl/kuroshiro/issues/1821). There is no drawing: the page was built from this text.

## Routes

| Route | Shows |
|---|---|
| `/assistant` | The conversation, or "The Assistant is off" while no provider is configured. |

The bar has the entry "Assistant" between "Plugins" and "Instance", and the phone a fourth bottom tab of the same name, only while the Instance facts say `assistantEnabled`. It is current on `/assistant`. The Instance facts are read again when a save in Instance Settings turns the Assistant on or off, so the entry comes and goes without a reload.

## The conversation

The page is for one thing: asking for a Plugin, or for a change to one, and seeing what was done.

Title line "Assistant", with the plain button "New conversation" at its right. Under it, on the heavy rule, the conversation; at its end the line of a running turn, a closing note and a failed turn's notice; under it the composer. The composer sticks to the foot of the window, above the bottom tabs on a phone, so it stays in reach under a long conversation. While the admin is at the end of the page it follows what arrives; once they scroll up it stays where they put it.

### An empty conversation

Two paragraphs and three example prompts:

- "It lists and reads your Plugins, creates and changes them, reads the data a Template can see and renders a Template to the image a Device would receive. It does not delete anything and does not touch Devices or Screens."
- "A change it makes to a Plugin is saved at once, without asking, and there is no undo."
- The heading "Try one of these" over the prompts, each a button. Pressing one fills the input and gives it the focus; nothing is sent until the admin sends it.

### A message

Each message is an `article` under the small heading "You" or "Assistant", with a rule under it.

- **What the admin wrote** is shown as written, line breaks kept. It is never rendered as Markdown.
- **A reply** is rendered as Markdown and sanitised: only what Markdown itself yields is kept (paragraphs, emphasis, lists, headings, code, quotes, tables, links). No image is rendered, so that an address the model made up is never fetched. A link opens in another tab. Code and a table scroll sideways inside themselves and take the keyboard's focus.
- **A model's reasoning** is not shown.

### A tool call

Each call the model makes is a bordered line in the reply, in the order the calls and the text came: the loading mark while it runs, a check once it answered, the problem icon when it failed or was stopped. The Plugin's name is a link to its page once the Plugin has an id.

| Tool | Running | Answered | Failed | Its turn ended first |
|---|---|---|---|---|
| `list-plugins` | "Listing the Plugins" | "Listed the Plugins" | "Could not list the Plugins" | "Stopped while listing the Plugins" |
| `get-plugin` | "Reading {Plugin}" | "Read {Plugin}" | "Could not read {Plugin}" | "Stopped while reading {Plugin}" |
| `create-plugin` | "Creating {Plugin}" | "Created {Plugin}" | "Could not create {Plugin}" | "Stopped while creating {Plugin}" |
| `update-plugin` | "Changing {Plugin}" | "Changed {Plugin}" | "Could not change {Plugin}" | "Stopped while changing {Plugin}" |
| `preview-plugin-data` | "Reading the data of {Plugin}" | "Read the data of {Plugin}" | "Could not read the data of {Plugin}" | "Stopped while reading the data of {Plugin}" |
| `render-plugin` | "Rendering {Plugin}" | "Rendered {Plugin}" | "Could not render {Plugin}" | "Stopped while rendering {Plugin}" |

- **The Plugin's name** is the one a tool answered for that id anywhere in the conversation, the newest winning; before any did, the name a `create-plugin` or `update-plugin` call itself carries, and otherwise "this Plugin". The `name` a data preview or a render carries is an instance name override, not the Plugin's name, and is not shown.
- **A render** shows its PNG in a plate under the line, named "{Plugin} as rendered".
- **A failed call** shows why under its line, in mono: the tool's refusal as it was given to the model, or Liquid's error for a Template that did not render.
- **"Stopped while"**, not "did not": a turn the admin stopped, or one that failed, leaves a call without its answer, and the server may have finished what it had begun.
- A tool the page does not know reads "Calling {tool}", "Called {tool}", "{tool} failed" and "Stopped while calling {tool}".

### The composer

A textarea named "Message to the Assistant", placeholder "Ask for a Plugin, or for a change to one", over the line "Enter sends, Shift and Enter starts a new line." (not shown under a coarse pointer) and the primary button "Send".

- Enter or "Send" sends the message (under a coarse pointer, a touch keyboard with no Shift, Enter is a new line and only "Send" sends; the textarea has `enterkeyhint="enter"`), empties the input and leaves the focus in it, whether the button was pressed by mouse or by keyboard. A message of nothing but white space is not sent.
- **While a turn runs** the button is "Stop", plain, and the line "The Assistant is working" with the loading mark stands over the composer. What is typed meanwhile stays in the input; Enter does not send it.
- **"Stop"** ends the turn and gives the input the focus: the request is aborted, which ends the provider's request. What had arrived stays. A tool call it cut off stays in the conversation as "Stopped while …" and is left out of what the model is sent on the next turn.
- **A turn that ends while "Stop" has the focus** gives it to the input, since "Send" takes the place of "Stop". A focus anywhere outside the composer stays where it is. "Try again" on a failed turn, which leaves the page with its notice, gives the input the focus too.
- **How a turn ended** is told to a screen reader by a status region nobody sees: "The Assistant answered.", "The Assistant was stopped." or "The Assistant did not answer." It is empty while a turn runs and in an empty conversation, and "New conversation" over a running turn says nothing. A turn that ends with a closing note says nothing here either: the note is a status region of its own. A stream that broke off counts as failed. The reply itself is not a live region, so it is not read out piece by piece as it streams in.
- **"New conversation"** ends a running turn, empties the conversation and gives the input the focus. It asks nothing.

### A closing note

A turn that ended by itself and left no reply to read gets one soft line under it, in a live region. It goes with the next message, with "Try again" and with "New conversation".

| The turn | Says |
|---|---|
| Took all of its 20 steps and ended the last on a tool call | "It stopped after 20 steps. Send a message to let it go on." |
| Ended with nothing to show: the model answered nothing, or only reasoned | "It ended its turn without a reply. Send a message to ask again." |

A turn that replied, one the admin stopped and one that failed get no note.

### What is kept

The conversation lives in the browser tab's memory. It survives a visit to another page and back, with a message that was typed and not sent, and a turn that was running goes on meanwhile; a reload ends it. Nothing is stored by the API: every turn sends the whole conversation, without the image of any render: the API tells the model only that it rendered.

### States

| State | Shows |
|---|---|
| The Instance facts are loading or failed | The title line, then the loading line "Loading the Assistant" or the notice "Could not load the Assistant." |
| The Assistant is off | The empty state "The Assistant is off": "It is on once a base URL and a model are set for its provider." with the button "Set up the Assistant", which opens Instance Settings at `#assistant`. No "New conversation" and no composer. |
| A turn failed | The notice "The Assistant did not answer." with the reason and "Try again", under what had arrived. The reason is the provider's own words when the provider refused, and otherwise what the API client words. "Try again" asks for the answer again, and is there only while the failed turn made no tool call: asking again runs the turn from its start, and a Plugin it had created would be created a second time. After such a turn the admin goes on with a new message. |

A failed turn's reason:

| What happened | Reason |
|---|---|
| The provider refused, dropped the answer or did not answer in time | The provider's own words, or the API's for a provider that said nothing |
| The server did not answer, something else answered a 200 in its place (a proxy's sign-in page), or the connection broke under the answer | "Kuroshiro's server is not answering." |
| The answer ended before it was finished | "The answer broke off before it was finished." A tool call it left without its answer reads "Stopped while …", as after any failed turn. |
| The Assistant was turned off meanwhile (the chat route answers 404) | "The Assistant has been turned off." The Instance facts are read again, so the page turns to "The Assistant is off" and the navigation entry goes; the notice is what the conversation shows should the facts still say it is on. |
| The conversation is larger than the API accepts (413) | "The conversation has grown too large to send." with "New conversation" in place of "Try again", which could never work: every turn sends the whole conversation. |
| Any other refusal of the API | What the API client words for its code |

Nothing on the page is red.

### Phone

The whole page works on a phone. The composer stands above the bottom tabs; code and tables scroll inside themselves.

## Components it adds

None to the inventory. The page's own parts are the message, the tool call line and the Markdown block.

## Capability coverage

| Capability | Home |
|---|---|
| Ask a language model for a Plugin or for a change to one | The composer |
| See a reply as it is written | A message |
| See each tool call and reach the Plugin it touched | A tool call |
| See a render | A tool call of `render-plugin` |
| End a running turn | "Stop" |
| Start over | "New conversation" |
| Configure the provider, test the connection | [Instance Settings](./instance.md#assistant) |

## What it asks of the admin API

`POST /api/assistant/chat`, which answers the AI SDK's UI message stream and is the one route whose body and answer are not types of `kuroshiro-shared` (ADR-0081), and `assistantEnabled` in the Instance facts. Both exist. The step limit a closing note names is `ASSISTANT_STEP_LIMIT` of `kuroshiro-shared`, which the API stops at.

## Open points

Decided on the agent's own call:

- The entry stands between "Plugins" and "Instance", since the Assistant works on Plugins.
- A reply renders no image, whatever its address.
- A turn goes on while the admin is on another page.
- "Try again" on a failed turn, withheld once the turn made a tool call.
- The address `/assistant` says "The Assistant is off" while it is, in place of a "not found" page.
