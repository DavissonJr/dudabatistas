"use client";

/** Sol ou lua: o CSS mostra o ícone certo, então o servidor não precisa saber o tema. */
export default function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("tema", next);
    } catch {
      // navegação privada: vale só até fechar a página
    }
  };
  return (
    <button type="button" className="icon-btn theme-btn" onClick={toggle} aria-label="Trocar entre modo claro e escuro" title="Modo claro ou escuro">
      <svg className="i-moon" viewBox="0 0 24 24" width={17} height={17} aria-hidden="true">
        <path fill="currentColor" d="M20.6 14.4A9 9 0 0 1 9.600 3.400a.7.7 0 0 0-.95-.82 10 10 0 1 0 12.770 12.770.7.7 0 0 0-.82-.95z" />
      </svg>
      <svg className="i-sun" viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4.200" fill="currentColor" stroke="none" />
        <path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400" />
      </svg>
    </button>
  );
}
