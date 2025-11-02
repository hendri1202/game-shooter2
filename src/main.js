import { Game } from "./game.js";
import { Input } from "./input.js";
import { applySettingsToUI, loadSettings, readSettingsFromUI, saveSettings, show, hide } from "./ui.js";

const canvas = document.getElementById('game');
const hudScore = document.getElementById('hud-score');
const hudHigh = document.getElementById('hud-high');
const hudHp = document.getElementById('hud-hp');

const menu = document.getElementById('menu');
const pause = document.getElementById('pause');
const over = document.getElementById('gameover');
const finalScore = document.getElementById('final-score');

const btnStart = document.getElementById('btn-start');
const btnSettings = document.getElementById('btn-settings');
const btnSettings2 = document.getElementById('btn-settings-2');
const btnSettings3 = document.getElementById('btn-settings-3');
const btnSettingsClose = document.getElementById('btn-settings-close');
const btnPause = document.getElementById('btn-pause');
const btnResume = document.getElementById('btn-resume');
const btnRestart = document.getElementById('btn-restart');
const btnAgain = document.getElementById('btn-again');
const settingsPanel = document.getElementById('settings');

const settings = loadSettings();
applySettingsToUI(settings);

const input = new Input(canvas);
const game = new Game(canvas, input, settings);

game.onHud = ({ score, high, hp, shield }) => {
  hudScore.textContent = `Score: ${score}`;
  hudHigh.textContent = `High: ${high}`;
  hudHp.textContent = `HP: ${hp}${shield>0?`  (+${shield})`:''}`;
};

game.onGameOver = ({ score, high }) => {
  finalScore.textContent = `Score: ${score}  •  High: ${high}`;
  show(over); hide(pause); hide(menu);
};

// UI wiring
btnStart.addEventListener('click', () => { hide(menu); hide(settingsPanel); game.start(); });
btnSettings.addEventListener('click', () => { applySettingsToUI(settings); show(settingsPanel); });
btnSettings2.addEventListener('click', () => { applySettingsToUI(settings); hide(pause); show(settingsPanel); });
btnSettings3.addEventListener('click', () => { applySettingsToUI(settings); hide(over); show(settingsPanel); });
btnSettingsClose.addEventListener('click', () => {
  const s = readSettingsFromUI(); Object.assign(settings, s); saveSettings(settings); game.setSettings(settings); hide(settingsPanel);
});
btnPause.addEventListener('click', () => { game.pause(); show(pause); });
btnResume.addEventListener('click', () => { hide(pause); game.resume(); });
btnRestart.addEventListener('click', () => { hide(pause); hide(over); hide(menu); game.restart(); });
btnAgain.addEventListener('click', () => { hide(over); game.restart(); });

// Keyboard pause toggle
window.addEventListener('keydown', (e)=>{
  if (e.key === 'p' || e.key === 'P') {
    if (game.state === 'playing') { game.pause(); show(pause); }
    else if (game.state === 'paused') { hide(pause); game.resume(); }
  }
});

// Initial state: show menu, size canvas
function fitCanvas() {
  // Ensure canvas has a size for DPR calc
  canvas.style.width = '100%'; canvas.style.height = '100%';
  game.resize();
}
fitCanvas();
show(menu);

