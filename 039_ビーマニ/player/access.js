export function publicPage(href) {
  const page = new URL(href);
  if (!/^https?:$/.test(page.protocol) || /^(localhost$|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/i.test(page.hostname)
      || !page.hostname.includes('.') || page.hostname.endsWith('.local')) return null;
  return page.origin + page.pathname;
}

export async function showAddresses(message, list) {
  list.replaceChildren();
  message.textContent = '待受状態を確認しています…';
  const page = publicPage(location.href);
  let urls;
  try {
    const response = await fetch('./access.json', { cache:'no-store' });
    if (!response.ok) throw new Error();
    urls = (await response.json()).urls.filter(url =>
      /^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)[\d.]+:\d+\/player\/$/.test(url));
  } catch {
    if (!page) {
      message.textContent = 'サーバーのLAN待受情報を取得できません。Windowsで起動状況を確認してください。';
      return;
    }
    urls = [page];
  }
  if (!urls.length) {
    message.textContent = '現在、iPhoneから接続できるLANモードで起動していません。Windows側で通常サーバーを停止してから、プロジェクトで次のコマンドを実行し、表示されたページを開いてください。';
    const cmd = document.createElement('code');
    cmd.textContent = 'npm run start:player -- --lan';
    list.append(cmd);
    return;
  }
  message.textContent = 'Windows PCとiPhoneを同じWi-Fiに接続してください。iPhoneのSafariで次のURLにアクセスしてください。端末からの接続は未確認です。';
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
