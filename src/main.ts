import './style.css';
import { GameEngine } from './game/GameEngine';
import { UIManager } from './ui/UIManager';

const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const espCanvas = document.getElementById('esp-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const engine = new GameEngine(gameCanvas, espCanvas);
new UIManager(engine, uiRoot);

// Expose minimal read-only handle for debugging/verification
(window as unknown as { __pzEngine: GameEngine }).__pzEngine = engine;
