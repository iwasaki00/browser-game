export const DEFAULT_KEYS = Object.freeze(['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'Space']);
const storageKey = 'rhythm-audio-lab.keys.v1';
const supported = /^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|Space|Arrow(?:Up|Down|Left|Right)|(?:BracketLeft|BracketRight|Backquote|Minus|Equal|Semicolon|Quote|Backslash|IntlBackslash|IntlYen|Comma|Period|Slash))$/;

export function validBindings(values) {
  return Array.isArray(values) && values.length === DEFAULT_KEYS.length
    && values.every(code => typeof code === 'string' && supported.test(code)) && new Set(values).size === values.length;
}

export function loadBindings(storage) {
  try {
    const values = JSON.parse(storage.getItem(storageKey));
    if (validBindings(values)) return values;
  } catch { /* Use defaults if storage is unavailable or a saved value is malformed. */ }
  return [...DEFAULT_KEYS];
}

export function saveBindings(storage, values) {
  if (!validBindings(values)) throw new Error('重複しない6個のキーを割り当ててください。');
  storage.setItem(storageKey, JSON.stringify(values));
}

export const keyLabel = code => code.replace(/^Key|^Digit/, '');
export const currentKeyText = (values, lanes) => lanes.map((lane, index) => `${lane}：${keyLabel(values[index])}`).join(' / ');
export const textInput = target => Boolean(target?.closest?.('input, select, textarea, [contenteditable], [role="textbox"]'));

export function bindKeySettings({ dialog, open, rows, message, current, reset, save, lanes, applied, storage, beforeOpen, onChange }) {
  let draft, selected = -1;
  const buttons = lanes.map((lane, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      selected = index;
      update();
      message.textContent = `${lane} に割り当てるキーを押してください。Escで入力を取り消せます。`;
    });
    rows.append(button);
    return button;
  });
  function update() {
    buttons.forEach((button, index) => {
      button.textContent = `${lanes[index]}　${keyLabel(draft[index])}`;
      button.setAttribute('aria-pressed', String(index === selected));
    });
    if (current) current.textContent = currentKeyText(draft, lanes);
  }
  open.addEventListener('click', () => {
    beforeOpen();
    draft = [...applied()];
    selected = -1;
    message.textContent = '変更するレーンを選んでください。';
    update();
    dialog.showModal();
  });
  dialog.addEventListener('keydown', event => {
    if (selected < 0) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'Escape') { selected = -1; update(); message.textContent = '入力を取り消しました。'; return; }
    if (!supported.test(event.code) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
      message.textContent = '英数字、記号、矢印、Spaceのいずれかを単独で押してください。';
      return;
    }
    if (draft.includes(event.code) && draft[selected] !== event.code) {
      message.textContent = 'そのキーは別のレーンで使用中です。';
      return;
    }
    const lane = lanes[selected];
    draft[selected] = event.code;
    const label = keyLabel(event.code);
    selected = -1;
    update();
    message.textContent = `${lane} = ${label} に設定しました。変更を反映するには「保存」を押してください。`;
  });
  reset.addEventListener('click', () => { draft = [...DEFAULT_KEYS]; selected = -1; update(); message.textContent = '初期配置を選びました。「保存」で反映します。'; });
  save.addEventListener('click', () => {
    try { saveBindings(storage(), draft); onChange([...draft]); dialog.close(); }
    catch { message.textContent = 'キーを保存できません。ブラウザのローカル保存設定を確認してください。'; }
  });
}
