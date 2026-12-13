/**
 * Local Context augmentation for the `slots` service.
 *
 * The alpha.2 line ships the slots service at runtime (the web frontend's
 * platform seed provides `ctx.slots`, and core client packages call
 * `ctx.slots.inject/register`) but does not augment `@deepseek-ai/cordis`'s
 * `Context` in the published `dsh-client-ui-slots` types. This plugin declares
 * the seat it consumes so it typechecks standalone; the runtime contract comes
 * from the host, unchanged.
 *
 * DSH 0.3.0 note: `settings.plugins.tab` was removed in v0.2.2-rc.3. Support
 * cards now share a `plugin-settings.item` list slot registered under the
 * `plugin-settings` section (the same rendezvous other connectors use). We
 * declare that slot here so the card keeps its typed store/locale/inject
 * composition, and add the `entries`/`subscribe` seats the rendezvous needs.
 */
import type { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'

declare module '@deepseek-ai/cordis' {
  interface Context {
    slots: SlotCore & {
      inject: (
        name: string,
        register: () => unknown,
        options?: { key?: string },
      ) => unknown
      entries: (name: string) => readonly { options?: { id?: string } }[]
      subscribe: (name: string, listener: () => void) => () => void
    }
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    'plugin-settings.item': {
      kind: 'list'
      scope: 'root'
      owner: object
    }
  }
}
