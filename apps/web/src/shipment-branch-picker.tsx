import { useEffect, useId, useState } from "react"
import { pageSize, purchaseBranchListSchema } from "@rawmat/shared"
import type { ReferenceOption } from "@rawmat/shared"
import { request, unavailable } from "./api"

type BranchResults = { query: string; items: ReferenceOption[]; total: number }
const noSuggestions: ReferenceOption[] = []

export function ShipmentBranchPicker({ label, value, select, exclude, recent = noSuggestions }: {
  label: string; value?: ReferenceOption; select: (value: ReferenceOption) => void
  exclude?: string; recent?: ReferenceOption[]
}) {
  const id = useId()
  const [term, setTerm] = useState<string | null>()
  const [results, setResults] = useState<BranchResults>()
  const [failed, setFailed] = useState<string>()
  const [highlight, setHighlight] = useState(-1)
  const open = term !== undefined
  const query = term?.trim() ?? ""
  const current = results?.query === query ? results : undefined
  const suggested = query ? noSuggestions : recent.filter((option) => option.id !== exclude)
  const options = [...suggested, ...(current?.items ?? []).filter(({ id }) =>
    id !== exclude && !suggested.some((option) => option.id === id))]

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setFailed(undefined)
      try {
        const response = await request(`/api/shipments/branches?${new URLSearchParams({ search: query })}`,
          undefined, "GET", controller.signal)
        if (!response.ok) throw new Error()
        const data = purchaseBranchListSchema.parse(await response.json())
        if (!controller.signal.aborted) setResults({ query, ...data })
      } catch {
        if (!controller.signal.aborted) setFailed(query)
      }
    }, query ? 200 : 0)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [open, query])

  function close() {
    setTerm(undefined)
    setHighlight(-1)
  }

  function choose(option: ReferenceOption) {
    select(option)
    close()
  }

  return <div className="shipment-branch-picker">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="search" role="combobox" autoComplete="off" maxLength={120} aria-required="true"
      aria-expanded={open} aria-controls={`${id}-options`} aria-autocomplete="list"
      aria-activedescendant={open && options[highlight] ? `${id}-option-${highlight}` : undefined}
      placeholder="ابحث عن شعبة واخترها" value={term ?? value?.name ?? ""}
      onFocus={(event) => { setTerm(null); event.currentTarget.select() }}
      onClick={() => { if (!open) setTerm(null) }} onBlur={close}
      onChange={(event) => { setTerm(event.target.value); setHighlight(-1) }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) { event.preventDefault(); close(); return }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault()
          if (!open) setTerm(null)
          if (!options.length) return
          const next = event.key === "ArrowDown" ? (highlight + 1) % options.length
            : (highlight <= 0 ? options.length - 1 : highlight - 1)
          setHighlight(next)
          document.getElementById(`${id}-option-${next}`)?.scrollIntoView({ block: "nearest" })
        }
        if (event.key === "Enter" && open) {
          event.preventDefault()
          const option = options[highlight] ?? (options.length === 1 ? options[0] : undefined)
          if (option) choose(option)
        }
      }} />
    <div className="shipment-branch-options" hidden={!open}>
      <ul id={`${id}-options`} role="listbox" aria-label={label}>
        {options.map((option, index) => <li key={option.id} id={`${id}-option-${index}`} role="option"
          className={highlight === index ? "highlighted" : undefined} aria-selected={option.id === value?.id}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>
          {option.name}{suggested.some(({ id }) => id === option.id) && <small> · وجهة سابقة</small>}
        </li>)}
      </ul>
      {failed === query && <p role="status" className="error">{unavailable}</p>}
      {failed !== query && !current && <p role="status">جارٍ تحميل الشعب…</p>}
      {current && options.length === 0 && <p role="status">لا توجد شعب مطابقة.</p>}
      {current && current.total > pageSize && <p className="table-note">اكتب جزءًا من الاسم للعثور على شعب أخرى.</p>}
    </div>
  </div>
}
