import type { UIMessage } from 'ai'
import type { App } from 'vue'
import { useChat } from '@ai-sdk/vue'
import { DefaultChatTransport } from 'ai'
import { computed, effectScope, getCurrentInstance, ref } from 'vue'
import { streamAssistantTurn } from '@/api/assistant'

export type TurnEnding = 'answered' | 'stopped' | 'failed'

function startConversation() {
  const lastEnding = ref<TurnEnding>()
  const startingOver = ref(false)
  const chat = useChat<UIMessage>({
    transport: new DefaultChatTransport({ fetch: (_address, init) => streamAssistantTurn(init ?? {}) }),
    onFinish({ isAbort, isError }) {
      lastEnding.value = isAbort ? 'stopped' : isError ? 'failed' : 'answered'
    },
  })
  const running = computed(() => chat.status.value === 'submitted' || chat.status.value === 'streaming')

  return {
    messages: chat.messages,
    /** What is typed and not yet sent. */
    draft: ref(''),
    /** A turn is under way: sent and not yet answered, or being answered. */
    running,
    /** How the last turn ended. Nothing while a turn runs, in a conversation that holds no message and while it is started over. */
    ending: computed(() => (running.value || startingOver.value || chat.messages.value.length === 0 ? undefined : lastEnding.value)),
    /** Why the last turn ended without an answer, in the provider's or the API client's words. */
    failure: computed(() => chat.error.value?.message),
    send(text: string) {
      void chat.sendMessage({ text })
    },
    stop() {
      void chat.stop()
    },
    /** Asks again for the answer the last turn did not get. */
    retry() {
      chat.clearError()
      void chat.regenerate()
    },
    async startOver() {
      startingOver.value = true
      await chat.stop()
      chat.clearError()
      chat.messages.value = []
      startingOver.value = false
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
  const scope = effectScope(true)
  const conversation = scope.run(startConversation)!
  conversations.set(app, conversation)
  app.onUnmount(() => {
    conversation.stop()
    scope.stop()
  })
  return conversation
}
