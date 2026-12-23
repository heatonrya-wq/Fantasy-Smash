// What each item does, so a deal can give every owner some of each kind (docs/manager-mode.md). An item that isn't here is 'other'.

const KINDS = {
  swing: 'beam-sword deaths-scythe fan fire-bar golden-hammer hammer home-run-bat killing-edge lip-s-stick lips-stick ore-club star-rod',
  shoot: 'banana-gun bombchu drill fire-flower gust-bellows ray-gun staff steel-diver super-scope cracker-launcher',
  throw: 'beehive beetle blue-shell boomerang boss-galaga cucco fairy-bottle freezie green-shell hocotate-bomb hothead killer-eye mr-saturn ramblin-evil-mushroom red-shell spiny-shell black-hole pow-block soccer-ball deku-nut flipper',
  explode: 'blast-box bob-omb bomber gooey-bomb motion-sensor-bomb smart-bomb x-bomb unira',
  heal: 'dango food heart-container maxim-tomato team-healer party-ball superspicy-curry sandbag',
  power: 'bullet-bill bunny-hood cloaking-device daybreak daybreak-parts dragoon dragoon-parts franklin-badge golden-gun lightning metal-box p-wing poison-mushroom rage-blaster rocket-belt screw-attack back-shield special-flag starman super-leaf super-mushroom super-star timer stopwatch warp-star super-launch-star star',
  trap: 'banana-peel barrel-cannon bumper pitfall smoke-ball spring',
};
const OF = new Map(Object.entries(KINDS).flatMap(([kind, slugs]) => slugs.split(' ').map(s => [s, kind] as const)));
export const itemKind = (slug: string): string => OF.get(slug) ?? 'other';

/**
 * Gives `each` things to every owner, going through the kinds one after the other, so everyone gets nearly the same number of each kind.
 * `shuffled` is in the order they are drawn. The owner who goes first moves on by one every round, so nobody always chooses first.
 */
export function dealKinds<T extends { slug: string }>(shuffled: T[], owners: string[], each: number): Array<{ owner: string; thing: T }> {
  const kinds = [...new Set(shuffled.map(t => itemKind(t.slug)))].map(k => shuffled.filter(t => itemKind(t.slug) === k));
  // Kinds that go round come first, a full round of one kind at a time. What is left of every kind is mixed for the last rounds.
  const full = kinds.map(k => k.slice(0, Math.floor(k.length / owners.length) * owners.length)), rest = kinds.flatMap((k, i) => k.slice(full[i]!.length));
  const rounds: T[][] = [];
  for (let r = 0; full.some(k => k.length > r * owners.length); r++) for (const k of full) if (k.length > r * owners.length) rounds.push(k.slice(r * owners.length, (r + 1) * owners.length));
  const order = [...rounds.flat(), ...rest].slice(0, each * owners.length);
  return order.map((thing, i) => ({ owner: owners[(i + Math.floor(i / owners.length)) % owners.length]!, thing }));
}
