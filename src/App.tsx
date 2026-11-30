import { useEffect } from 'react';
import { Scene } from './Scene';
import { LuxuryHUD } from './components/UI/LuxuryHUD';
import { Uploader } from './components/UI/Uploader';
import { useTreeStore } from './stores/useTreeStore';

export function App() {
  const initDefaultMemories = useTreeStore((s) => s.initDefaultMemories);
  const toggleFormation = useTreeStore((s) => s.toggleFormation);

  // Initialize curated gilded holiday keepsakes on mount
  useEffect(() => {
    initDefaultMemories();
  }, [initDefaultMemories]);

  // Spacebar shortcut toggles seamlessly between Formed (1.0) and Chaos (0.0)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        toggleFormation();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleFormation]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#020605]">
      <Scene />
      <LuxuryHUD />
      <Uploader />
    </main>
  );
}

export default App;
