/** Marks admin pages so globals.css can keep them wide enough for tables. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="admin">{children}</div>;
}
