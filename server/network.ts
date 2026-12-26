/**
 * The name a visitor's address is counted under. One person on IPv6 holds a whole /64, and their
 * device changes address within it, so IPv6 is counted by its first four groups. IPv4 stays whole.
 */
export function networkKey(address: string): string {
  const bare = address.split("%")[0];
  if (!bare.includes(":")) return address;
  // An IPv4 address written the IPv6 way is that IPv4 address.
  const mapped = /^[0:]+:ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(bare);
  if (mapped) return mapped[1];
  // A dotted tail stands for the last two groups; "::" stands for as many zero groups as are missing.
  const [head, tail] = bare.replace(/\d+\.\d+\.\d+\.\d+$/, "0:0").split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
  const groups = [...left, ...gap, ...right];
  if (groups.length !== 8) return address;
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}
