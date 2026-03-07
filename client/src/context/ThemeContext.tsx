import {createContext, useContext, useState, useEffect} from 'react'

interface ThemeContextType {
    theme: string;
    toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({children}: {children: React.ReactNode}){

    const [theme, settheme] = useState(
        () => localStorage.getItem('theme') || 
        (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    );

    //update theme when state changes
    useEffect(()=>{
        const root = window.document.documentElement;
        root.classList.remove('light', "dark");
        root.classList.add(theme)
        localStorage.setItem('theme', theme)
    },[theme])

    const toggleTheme = () => {
        settheme((prev)=> (prev === 'light' ? 'dark' : "light"))
    }

    return (
        <ThemeContext.Provider value={{theme, toggleTheme}}>
            {children}
        </ThemeContext.Provider>
    )
}

export function useTheme(){
    const context = useContext(ThemeContext)  // ✅ fixed here
    if(context === undefined){
        throw new Error('useTheme must be used within a ThemeProvider')
    }
    return context;
}