export function facebookAdLink(value: unknown): string | null {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || !['www.facebook.com','facebook.com','m.facebook.com','business.facebook.com'].includes(url.hostname) || url.username || url.password || url.port) return null;
  const path = url.pathname.replace(/\/$/,'');
  const id = (name: string) => /^\d+$/.test(url.searchParams.get(name) || '');
  const library = path === '/ads/library' && id('id');
  const post = /^\/(?:[\w.]+\/)?(?:posts|permalink|videos)\/[\w.]+$/.test(path);
  const reel = /^\/reel\/\d+$/.test(path);
  const watch = path === '/watch' && id('v');
  const story = ['/story.php','/permalink.php'].includes(path) && /^[\w.]+$/.test(url.searchParams.get('story_fbid') || '') && id('id');
  return library || post || reel || watch || story ? url.href : null;
}
