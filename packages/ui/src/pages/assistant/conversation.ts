import type { UIMessage } from 'ai'
import type { App } from 'vue'
import type { TurnEnding } from './turnEnding'
import { useChat } from '@ai-sdk/vue'
import { DefaultChatTransport } from 'ai'
import { computed, effectScope, getCurrentInstance, ref, shallowRef } from 'vue'
import { streamAssistantTurn } from '@/api/assistant'
import { useInstanceFacts } from '@/reads/sharedReads'
import { keptRenderImages, withoutRenderImages } from './toolCalls'
import { endingOf, failureOf, saysAssistantIsOff } from './turnEnding'

function startConversation(rereadInstanceFacts: () => void) {
  const ending = shallowRef<TurnEnding>({})
  const chat = useChat<UIMessage>({
    transport: new DefaultChatTransport({
      fetch: (_address, init) => streamAssistantTurn(init ?? {}),
      prepareSendMessagesRequest: ({ messages }) => ({ body: { messages: withoutRenderImages(messages) } }),
    }),
    onFinish({ message, finishReason, isAbort, isError }) {
      ending.value = isAbort || isError ? {} : endingOf(message, finishReason)
    },
    onError(error) {
      if (saysAssistantIsOff(error))
        rereadInstanceFacts()
    },
  })
  const renderImages = keptRenderImages()
  const running = computed(() => chat.status.value === 'submitted' || chat.status.value === 'streaming')

  function forgetEnding() {
    ending.value = {}
    chat.clearError()
  }

  return {
    messages: chat.messages,
    /** The address of the image a render answered, built once per tool call. */
    renderImageOf: renderImages.of,
    /** What is typed and not yet sent. */
    draft: ref(''),
    /** A turn is under way: sent and not yet answered, or being answered. */
    running,
    /** Why the last turn ended without an answer, and what may put it right. */
    failure: computed(() => chat.error.value ? failureOf(chat.error.value) : ending.value.failure),
    /** What there is to say under a turn that ended by itself and left no reply to read. */
    closingNote: computed(() => ending.value.note),
    send(text: string) {
      forgetEnding()
      void chat.sendMessage({ text })
    },
    stop() {
      void chat.stop()
    },
    /** Asks again for the answer the last turn did not get. */
    retry() {
      forgetEnding()
      void chat.regenerate()
    },
    async startOver() {
      await chat.stop()
      forgetEnding()
      chat.messages.value = []
      renderImages.forget()
    },
  }
}

export type Conversation = ReturnType<typeof startConversation>

/*
The conversation belongs to the app, not to the page: it is still there after a visit to a Plugin, with what was
typed and not sent, and a turn that was under way goes on meanwhile. It is kept by app so that this module,
and the AI SDK with it, is fetched with the Assistant page and not with the shell.
*/
const conversations = new WeakMap<App, Conversation>()

/** The one conversation of this browser tab, started by the first use and gone with a reload. */
export function useConversation(): Conversation {
  const app = getCurrentInstance()?.appContext.app
  if (!app)
    throw new Error('useConversation is called in a component\'s setup.')
  const held = conversations.get(app)
  if (held)
    return held
  const facts = useInstanceFacts()
  const scope = effectScope(true)
  const conversation = scope.run(() => startConversation(() => void facts.reload()))!
  conversations.set(app, conversation)
  app.onUnmount(() => {
    conversation.stop()
    scope.stop()
  })
  return conversation
}
