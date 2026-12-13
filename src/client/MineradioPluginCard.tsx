/**
 * Mineradio card registered into the shared 《插件设置》 section's item ledger
 * (`plugin-settings.item` in DSH 0.3.0; the old `settings.plugins.tab` slot was
 * removed in v0.2.2-rc.3 together with the settings-plugins package): the
 * master on/off switch — name, description, and one toggle. Every other knob
 * lives in the General settings' Appearance row, so the card stays the same
 * shape as the other support-plugin cards.
 */
import { IconCheckOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
// The `plugin-settings.item` SlotMap merge lives in dsh-slots.d.ts (a global
// declaration picked up by tsconfig; the 0.3.0 host declares that slot at
// runtime only).
import type { createMineradioRowStore } from './settings-store.ts'
import css from './MineradioPluginCard.module.css'

/** Injected business face: the master enable write. */
export interface MineradioPluginCardInjected {
  /** Switch the glass layer on or off. */
  setEnabled: (enabled: boolean) => void
}

/** Full component props: runtime share + store share + locale seat + injected face. */
export type MineradioPluginCardComponentProps =
  PropsRuntime<'plugin-settings.item'> & PropsStore<ReturnType<typeof createMineradioRowStore>>
  & PropsLocale<'settings.mineradio'> & InjectFace<MineradioPluginCardInjected>

/**
 * Render the Mineradio plugin card.
 * @param props - composed slot props.
 * @returns the card list item.
 */
export function MineradioPluginCard(props: MineradioPluginCardComponentProps) {
  const { t, setEnabled, useStore } = props
  const enabled = useStore(s => s.enabled)
  return (
    <li className={css.card}>
      <div className={css.head}>
        <div className={css.text}>
          <div className={css.title}>{t('mineradio.title')}</div>
          <div className={css.description}>{t('mineradio.description')}</div>
        </div>
        <button
          type="button"
          className={css.toggle}
          aria-pressed={enabled}
          onClick={() => { setEnabled(!enabled) }}
        >
          <span className={css.check}>
            {enabled && <IconCheckOutlineRegular size={16} />}
          </span>
          {enabled ? t('mineradio.enable') : t('mineradio.disable')}
        </button>
      </div>
    </li>
  )
}
