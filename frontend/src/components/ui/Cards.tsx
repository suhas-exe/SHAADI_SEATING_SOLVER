import type { ReactNode } from "react";
import { Corners } from "../../theme/Ornaments";

interface PageHeaderProps {
  eyebrow: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

/** "STEP 2 OF 3 · RULES", a serif title, a line of help and the page's main buttons. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: PageHeaderProps) {
  return (
    <div className="page-header">
      <div className="page-header-text">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="display">{title}</h1>
        {subtitle && <div className="page-subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </div>
  );
}

interface GoldCardProps {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  ornate?: boolean;
}

/** A dark card with a gold border; `ornate` adds corner flourishes. */
export function GoldCard({
  title,
  aside,
  children,
  className = "",
  ornate = true,
}: GoldCardProps) {
  return (
    <section className={`gold-card${ornate ? " is-ornate" : ""} ${className}`}>
      {ornate && <Corners />}
      {(title || aside) && (
        <div className="gold-card-head">
          {title && <h2 className="gold-card-title">{title}</h2>}
          {aside && <div className="gold-card-aside">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

interface StatCardProps {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "default" | "good" | "bad";
}

export function StatCard({
  label,
  value,
  note,
  tone = "default",
}: StatCardProps) {
  return (
    <div className={`stat-card tone-${tone}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <div className="stat-row">{children}</div>;
}
