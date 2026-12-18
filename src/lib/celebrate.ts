/** A short animated check mark that floats over whatever page comes next. */
export function celebrate(text = "Terkirim") {
  const el = document.createElement("div");
  el.className = "celebrate";
  el.setAttribute("role", "status");
  el.innerHTML = `<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M14 27l8 8 16-17"/></svg>`;
  el.append(Object.assign(document.createElement("span"), { textContent: text }));
  document.body.append(el);
  setTimeout(() => el.remove(), 1600);
}
