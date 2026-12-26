// The notice named in the address, if there is one. Only the page's own words count: a value like
// "constructor" or "__proto__" must not match what every object carries.
export function noticeFor<T>(notices: Record<string, T>, key: string | undefined): T | undefined {
  return key !== undefined && Object.hasOwn(notices, key) ? notices[key] : undefined;
}
