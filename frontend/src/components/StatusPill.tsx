import clsx from 'clsx'

type Tone = 'jade' | 'gold' | 'vermilion' | 'neutral'

const toneClass: Record<Tone, string> = {
  jade: 'border-jade/30 bg-jade/10 text-jade-soft',
  gold: 'border-gold/30 bg-gold/10 text-gold-soft',
  vermilion: 'border-vermilion/30 bg-vermilion/10 text-vermilion',
  neutral: 'border-subtle bg-ink-700/60 text-slateblue',
}

export function StatusPill({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs',
        toneClass[tone],
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {children}
    </span>
  )
}
