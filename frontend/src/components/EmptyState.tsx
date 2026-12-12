interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-subtle px-6 py-14 text-center">
      {icon && <div className="mb-3 text-slateblue/60">{icon}</div>}
      <p className="font-serif text-base text-parchment/90">{title}</p>
      {description && <p className="mt-1.5 max-w-md text-sm text-slateblue">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
