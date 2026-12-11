# Last Circuit boss acceptance

The campaign keeps early bosses recognizable. From wave 20, each periodic boss belongs to a distinct family layered on the old attack patterns. At 45 and 75, the family cycle speeds up and late variants get a wider guard, larger called group, or second separated hunting marker instead of relying solely on HP. Free Survival and the three wave-100 fights keep their own rules.

| Family | Telegraph and actual counterplay |
|---|---|
| Guardian | Preparatory ring, then a clearly drawn directional shield. Damage from the rear/side bypasses it. When it drops, the bonus-damage counter window is marked green. |
| Commander | A marked call lasts 1.65 seconds. Dealing enough damage inside the call interrupts it; otherwise allies appear on the boss's far side with spawn wind-up, never directly on the player. |
| Hunter | A forecast location locks at warning time; change course or dash beyond its drawn circle. Late Hunter adds one delayed target only when both circles stay separate, leaving an escape lane. |

The full engine tests use production TypeScript methods and real damage/collision/telegraph data, not a second simplified implementation. Execute from `app/`:

```bash
node --import tsx scripts/test-boss-mechanics.ts
node --import tsx scripts/test-boss-circuit.ts
node --import tsx scripts/test-boss-route.ts
```

The controlled source fixture checks firing direction, actual warning resolution, distinct final-boss interactions, two automatic phase transitions on each final, detours, and counts of actual summons/hazards. It removes randomized terrain in selected assertions, uses controlled timestamps/hits, and does not play 100 waves or estimate win rates. For human acceptance, fight each final without forcing HP and verify learning, readability, both route/choice counterplays, and device pacing on Android. Use practice mode without changing the user’s real save. Do not treat this fixture as an installed APK or a real-device test.
