export function publicPage(href) {
  const page = new URL(href);
  if (!/^https?:$/.test(page.protocol) || /^(localhost$|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i.test(page.hostname)
      || !page.hostname.includes('.') || page.hostname.endsWith('.local')) return null;
  return page.origin + page.pathname;
}

let requestId = 0;

export function parseAccess(data) {
  if (!Array.isArray(data?.urls)) throw new Error('接続情報の形式が異なります');
  const {urls} = data;
  if (!urls.length && ['local','unavailable'].includes(data.mode)) return data;
  if (data.mode === 'lan' && urls.length && urls.every(url => {
    if (typeof url !== 'string' || !/^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+:\d+\/player\/$/.test(url)) return false;
    const parsed = new URL(url);
    return parsed.port !== '0' && parsed.hostname === url.split('/')[2].split(':')[0];
  })) return data;
  throw new Error('旧サーバーまたは不正な待受情報です');
}

export async function showAddresses(message, list) {
  const id = ++requestId;
  list.replaceChildren();
  message.textContent = '待受状態を確認しています…';
  const page = publicPage(location.href);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 4000);
  let info;
  try {
    const response = await fetch('./access.json', {cache:'no-store', signal:abort.signal, redirect:'error'});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    info = parseAccess(await response.json());
  } catch (error) {
    if (id !== requestId) return;
    if (!page) {
      message.textContent = '接続情報を取得できませんでした。';
      const reason = document.createElement('p');
      const detail = error.name==='AbortError' ? 'タイムアウト' : error.message;
      reason.textContent = `旧サーバー、通信の中断、別のアプリによるポート使用の可能性があります（${detail}）。Windowsで起動中のサーバーとポートを確認し、旧版なら停止して最新版で起動してください。`;
      const retry = document.createElement('button');
      retry.textContent = '再試行';
      retry.onclick = () => showAddresses(message,list);
      list.append(reason,retry);
      return;
    }
    info = {mode:'public',urls:[page]};
  } finally { clearTimeout(timer); }
  if (id !== requestId) return;
  if (info.mode === 'unavailable') {
    message.textContent = '利用可能なWi-Fi／LANアドレスが見つかりません。Windowsのネットワーク接続を確認し、LAN用CMDを起動し直してください。';
    return;
  }
  if (info.mode === 'local') {
    message.textContent = 'このPC専用モードで起動しています。iPhoneから遊ぶにはLANモードで起動してください。';
    const step = document.createElement('p');
    step.textContent = 'Windowsで「ゲームサーバーを停止.cmd」または起動した端末のCtrl+Cで停止し、「iPhone接続でゲームサーバーを起動.cmd」か次のコマンドで起動します。';
    const cmd = document.createElement('code');
    cmd.textContent = 'npm run start:player -- --lan';
    list.append(step,cmd);
    return;
  }
  message.textContent = 'iPhoneのSafariで次のURLを開いてください。' +
    (info.mode==='lan' ? '同じWi-Fiに対応するアドレスを選びます。' : '') + '端末からの接続は未確認です。';
  const {urls} = info;
  for (const url of urls) {
    const row = document.createElement('div'), input = document.createElement('input'), copy = document.createElement('button');
    input.readOnly = true;
    input.value = url;
    input.setAttribute('aria-label','Safariで開くURL');
    copy.textContent = 'URLをコピー';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = 'コピーしました'; }
      catch {
        input.focus(); input.select();
        copy.textContent = document.execCommand('copy') ? 'コピーしました' : '選択してコピー';
      }
    };
    row.append(input,copy);
    list.append(row);
  }
}
