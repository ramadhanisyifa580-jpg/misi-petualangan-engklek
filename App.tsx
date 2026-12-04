/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { CharacterCustomizationPage } from './components/CharacterCustomizationPage';
import { EngklekBoardPage } from './components/EngklekBoardPage';
import { FinalePage } from './components/FinalePage';
import { HomePage } from './components/HomePage';
import { HowToPlayPage } from './components/HowToPlayPage';
import { IntroEngklekPage } from './components/IntroEngklekPage';
import { PlayerCountPage } from './components/PlayerCountPage';
import { QuizResultsPage } from './components/QuizResultsPage';
import { SoundSettingsModal } from './components/SoundSettingsModal';
import { TurnOrderPage } from './components/TurnOrderPage';
import { PLAYER_MARKER_COLORS } from './data/challenges';
import { createDefaultCharacter } from './data/customization';
import { CharacterConfig, ChildQuizReport, GameScreen, Player, SoundSettings } from './types/game';
import { stopSpeaking, syncBackgroundMusic } from './utils/audio';
import {
  clearStoredQuizReports,
  loadQuizReports,
  upsertChildQuizReport,
} from './utils/quizResultsStorage';

const STORAGE_SESSION_KEY = 'petualangan_engklek_session_v1';
const STORAGE_SOUND_KEY = 'petualangan_engklek_sound_v1';

interface SavedSession {
  sessionId?: string;
  players: Player[];
  currentPlayerIndex: number;
  screen: GameScreen;
}

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('HOME');
  const [resultsReturnScreen, setResultsReturnScreen] = useState<'HOME' | 'BOARD' | 'FINALE'>('HOME');
  const [sessionId, setSessionId] = useState<string>(() => `session_${Date.now()}`);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentPlayerIndex, setCurrentPlayerIndex] = useState(0);
  const [soundModalOpen, setSoundModalOpen] = useState(false);
  const [quizReports, setQuizReports] = useState<ChildQuizReport[]>(() => loadQuizReports());

  const [soundSettings, setSoundSettings] = useState<SoundSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SOUND_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SoundSettings>;
        return {
          sfxEnabled: parsed.sfxEnabled ?? true,
          voiceEnabled: parsed.voiceEnabled ?? true,
          musicEnabled: parsed.musicEnabled ?? true,
        };
      }
    } catch {
      // ignore storage errors
    }
    return { sfxEnabled: true, voiceEnabled: true, musicEnabled: true };
  });

  const [savedSession, setSavedSession] = useState<SavedSession | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedSession;
        if (parsed.players && parsed.players.length > 0 && parsed.screen === 'BOARD') {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });

  // Save sound settings & sync background music
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SOUND_KEY, JSON.stringify(soundSettings));
    } catch {
      // ignore
    }
    syncBackgroundMusic(soundSettings);
  }, [soundSettings]);

  // Start background music after first user gesture (required by browsers)
  useEffect(() => {
    const handleFirstInteraction = () => {
      syncBackgroundMusic(soundSettings);
    };
    window.addEventListener('pointerdown', handleFirstInteraction, { once: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [soundSettings]);

  // Persist active board session during gameplay
  useEffect(() => {
    if (screen === 'BOARD' && players.length > 0) {
      const session: SavedSession = { sessionId, players, currentPlayerIndex, screen };
      try {
        localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(session));
        setSavedSession(session);
      } catch {
        // ignore
      }
    } else if (screen === 'FINALE') {
      try {
        localStorage.removeItem(STORAGE_SESSION_KEY);
        setSavedSession(null);
      } catch {
        // ignore
      }
    }
  }, [screen, players, currentPlayerIndex]);

  const navigate = (nextScreen: GameScreen) => {
    stopSpeaking();
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPlayerCount = (count: number) => {
    const initialPlayers: Player[] = Array.from({ length: count }, (_, idx) => ({
      id: `player_${idx + 1}_${Date.now()}`,
      number: idx + 1,
      name: `Pemain ${idx + 1}`,
      markerColor: PLAYER_MARKER_COLORS[idx % PLAYER_MARKER_COLORS.length],
      character: createDefaultCharacter(idx),
      position: 0,
      stars: 0,
      completedChallenges: [],
      finished: false,
    }));
    setPlayers(initialPlayers);
    setCurrentPlayerIndex(0);
    navigate('CHARACTER_CUSTOMIZATION');
  };

  const handleUpdatePlayerCharacter = (
    index: number,
    name: string,
    character: CharacterConfig
  ) => {
    setPlayers((prev) =>
      prev.map((p, idx) => (idx === index ? { ...p, name, character } : p))
    );
  };

  const handleShuffleTurnOrder = () => {
    setPlayers((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setCurrentPlayerIndex(0);
  };

  const handleStartAdventure = () => {
    const newSessionId = `session_${Date.now()}`;
    setSessionId(newSessionId);
    setPlayers((prev) =>
      prev.map((p, idx) => ({
        ...p,
        id: `player_${idx + 1}_${newSessionId}`,
        position: 0,
        stars: 0,
        completedChallenges: [],
        finished: false,
        batikCreation: undefined,
        quizResults: [],
      }))
    );
    setCurrentPlayerIndex(0);
    navigate('BOARD');
  };

  const handleResumeSavedSession = () => {
    if (!savedSession) return;
    if (savedSession.sessionId) {
      setSessionId(savedSession.sessionId);
    }
    setPlayers(savedSession.players);
    setCurrentPlayerIndex(savedSession.currentPlayerIndex);
    navigate('BOARD');
  };

  const handleRecordQuizResult = (updatedPlayer: Player) => {
    setQuizReports((prev) => upsertChildQuizReport(prev, sessionId, updatedPlayer));
  };

  const handleOpenQuizResults = (from: 'HOME' | 'BOARD' | 'FINALE') => {
    setResultsReturnScreen(from);
    navigate('QUIZ_RESULTS');
  };

  const handleClearQuizHistory = () => {
    clearStoredQuizReports();
    setQuizReports([]);
  };

  return (
    <div className="min-h-screen text-slate-900 selection:bg-amber-200">
      {screen === 'HOME' && (
        <HomePage
          onStartNew={() => navigate('PLAYER_COUNT')}
          onResumeGame={handleResumeSavedSession}
          hasSavedSession={Boolean(savedSession)}
          onOpenIntro={() => navigate('INTRO_ENGKLEK')}
          onOpenHowToPlay={() => navigate('HOW_TO_PLAY')}
          onOpenQuizResults={() => handleOpenQuizResults('HOME')}
          completedChildrenCount={quizReports.length}
          onOpenSoundSettings={() => setSoundModalOpen(true)}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'INTRO_ENGKLEK' && (
        <IntroEngklekPage
          onBack={() => navigate('HOME')}
          onStartGame={() => navigate('PLAYER_COUNT')}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'HOW_TO_PLAY' && (
        <HowToPlayPage
          onBack={() => navigate('HOME')}
          onStart={() => navigate('PLAYER_COUNT')}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'PLAYER_COUNT' && (
        <PlayerCountPage
          onBack={() => navigate('HOME')}
          onSelectCount={handleSelectPlayerCount}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'CHARACTER_CUSTOMIZATION' && players.length > 0 && (
        <CharacterCustomizationPage
          players={players}
          onUpdatePlayer={handleUpdatePlayerCharacter}
          onBack={() => navigate('PLAYER_COUNT')}
          onComplete={() => navigate('TURN_ORDER')}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'TURN_ORDER' && players.length > 0 && (
        <TurnOrderPage
          players={players}
          onBack={() => navigate('CHARACTER_CUSTOMIZATION')}
          onShuffle={handleShuffleTurnOrder}
          onStartAdventure={handleStartAdventure}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'BOARD' && players.length > 0 && (
        <EngklekBoardPage
          players={players}
          currentPlayerIndex={currentPlayerIndex}
          soundSettings={soundSettings}
          onUpdatePlayers={(nextPlayers, nextIdx) => {
            setPlayers(nextPlayers);
            setCurrentPlayerIndex(nextIdx);
          }}
          onRecordQuizResult={handleRecordQuizResult}
          onOpenSoundSettings={() => setSoundModalOpen(true)}
          onOpenQuizResults={() => handleOpenQuizResults('BOARD')}
          onReturnHome={() => navigate('HOME')}
          onFinishGame={() => navigate('FINALE')}
        />
      )}

      {screen === 'FINALE' && players.length > 0 && (
        <FinalePage
          players={players}
          onPlayAgain={handleStartAdventure}
          onOpenQuizResults={() => handleOpenQuizResults('FINALE')}
          onReturnHome={() => navigate('HOME')}
          soundSettings={soundSettings}
        />
      )}

      {screen === 'QUIZ_RESULTS' && (
        <QuizResultsPage
          reports={quizReports}
          backLabel={
            resultsReturnScreen === 'BOARD'
              ? 'Kembali ke Papan'
              : resultsReturnScreen === 'FINALE'
              ? 'Kembali ke Hasil Akhir'
              : 'Kembali ke Beranda'
          }
          onBack={() => navigate(resultsReturnScreen)}
          onStartNewGame={() => navigate('PLAYER_COUNT')}
          onClearHistory={handleClearQuizHistory}
          soundSettings={soundSettings}
        />
      )}

      <SoundSettingsModal
        isOpen={soundModalOpen}
        onClose={() => setSoundModalOpen(false)}
        settings={soundSettings}
        onUpdate={setSoundSettings}
      />
    </div>
  );
}
