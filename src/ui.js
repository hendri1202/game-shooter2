export function show(el){ el.classList.remove('hidden'); }
export function hide(el){ el.classList.add('hidden'); }

export function loadSettings(){
  try{ const s = JSON.parse(localStorage.getItem('neon-arena:settings')||'{}');
    return { audio: s.audio ?? true, shake: s.shake ?? true, particles: s.particles ?? 'med' };
  }catch{ return { audio:true, shake:true, particles:'med' }; }
}
export function saveSettings(s){
  localStorage.setItem('neon-arena:settings', JSON.stringify(s));
}

export function applySettingsToUI(settings) {
  const audio = document.getElementById('opt-audio');
  const shake = document.getElementById('opt-shake');
  const particles = document.getElementById('opt-particles');
  if (audio) audio.checked = !!settings.audio;
  if (shake) shake.checked = !!settings.shake;
  if (particles) particles.value = settings.particles || 'med';
}

export function readSettingsFromUI() {
  const audio = document.getElementById('opt-audio');
  const shake = document.getElementById('opt-shake');
  const particles = document.getElementById('opt-particles');
  return { audio: !!audio?.checked, shake: !!shake?.checked, particles: particles?.value || 'med' };
}

