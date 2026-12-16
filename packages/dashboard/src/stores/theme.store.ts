import { create } from 'zustand';

export type Tema = 'claro' | 'escuro';

interface ThemeState {
    tema: Tema;
    setTema: (tema: Tema) => void;
    toggle: () => void;
}

const THEME_KEY = 'nfp_tema';

/**
 * Tema inicial: o salvo; sem nada salvo, o escuro, que é a cara do "Grafo
 * noturno". Quem prefere o claro troca uma vez e fica guardado.
 */
export function temaInicial(): Tema {
    if (typeof localStorage !== 'undefined') {
        const salvo = localStorage.getItem(THEME_KEY);
        if (salvo === 'claro' || salvo === 'escuro') return salvo;
    }
    return 'escuro';
}

function aplicar(tema: Tema): void {
    if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = tema;
    }
}

/** Store de tema claro/escuro, persistido e aplicado ao <html data-theme>. */
export const useThemeStore = create<ThemeState>((set, get) => {
    const inicial = temaInicial();
    aplicar(inicial);
    return {
        tema: inicial,
        setTema: (tema) => {
            if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_KEY, tema);
            aplicar(tema);
            set({ tema });
        },
        toggle: () => get().setTema(get().tema === 'claro' ? 'escuro' : 'claro'),
    };
});
