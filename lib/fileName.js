// 파일명 한글 깨짐 방지
// 맥·아이폰에서 올린 파일은 한글이 'ㅎ+ㅏ+ㄴ'처럼 자모가 풀린 형태(NFD)로 저장돼
// 일부 글꼴에서 깨져 보여요. 화면에 보일 때와 저장할 때 모두 붙은 형태(NFC)로 맞춰요.
export function nfc(name) {
  if (typeof name !== 'string') return name;
  try { return name.normalize('NFC'); } catch { return name; }
}

// 파일을 '원래 이름'으로 여는 주소 (app/api/file 참고)
// bucket: evidence | vendor-evidence | templates | announcement-files
export function fileUrl(bucket, path, name, download = false) {
  if (!path) return null;
  const n = encodeURIComponent(nfc(name) || 'file');
  return `/api/file/${bucket}/${n}?p=${encodeURIComponent(path)}${download ? '&dl=1' : ''}`;
}
