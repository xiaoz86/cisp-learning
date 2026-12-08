const importError = '无法载入私用题库。请检查导入链接或密钥，并确认网络连接。';

export async function loadTransferredBank(code) {
  try {
    let keyText = code;
    if (typeof code === 'string' && code.includes('#')) {
      const prefix = `${globalThis.location.origin}/add-question-bank#`;
      if (!code.startsWith(prefix)) throw new Error();
      keyText = code.slice(prefix.length);
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(keyText)) throw new Error();
    const base64 = keyText.replace(/-/g, '+').replace(/_/g, '/') + '=';
    const decoded = atob(base64);
    // Reject alternate encodings with non-zero padding bits.
    if (btoa(decoded) !== base64) throw new Error();
    const bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);

    const response = await fetch('/personal-question-bank.bin', {
      cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error();
    const packet = new Uint8Array(await response.arrayBuffer());
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: packet.subarray(0, 12), tagLength: 128 }, key, packet.subarray(12),
    );
    const text = new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
    JSON.parse(text);
    return text;
  } catch {
    throw new Error(importError);
  }
}
