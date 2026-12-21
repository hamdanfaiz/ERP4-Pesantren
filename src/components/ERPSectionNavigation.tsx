import { type ReactNode } from "react";
import { ERPHierarchicalNavigation } from "./ERPHierarchicalNavigation";

export type ERPSectionItem = { id: string; label: string; group?: string };

export function groupERPSections(items: readonly ERPSectionItem[], groups: Record<string, readonly string[]>) {
  const groupById = new Map(Object.entries(groups).flatMap(([group, ids]) => ids.map(id => [id, group] as const)));
  return items.map(item => ({ ...item, group: groupById.get(item.id) }));
}

/** Responsive navigation for modules with many related sections. */
export function ERPSectionNavigation({ items, value, onChange, label, children }: {
  items: readonly ERPSectionItem[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  children: ReactNode;
}) {
  if (!items.length) return <div className="min-w-0 space-y-4">{children}</div>;
  return <ERPHierarchicalNavigation items={items} value={value} onChange={onChange} label={label}>{children}</ERPHierarchicalNavigation>;
}
