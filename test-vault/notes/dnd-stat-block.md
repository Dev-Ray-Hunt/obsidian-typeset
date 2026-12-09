---
typeset-theme: dnd-homebrew.css
---
# D&D Homebrew Test Note

This note tests D&D-specific formatting: stat blocks, callouts, tables, and multi-column layout candidates.

This is a test dose thsi upsare is this working are we ok

is this a test I want to  make sure it is updating this is a test


---

## Read-Aloud Text

> [!read-aloud]
> The tavern falls silent as you push open the heavy oak door. The smell of woodsmoke and stale ale hangs in the air. In the corner, a hooded figure hunches over a mug, pointedly not looking in your direction. The barkeep — a stout dwarf woman with a magnificent braided beard — looks up from the glass she's polishing and fixes you with a measuring stare.
>
> *"We don't get many adventurers in these parts,"* she says. *"Not living ones, anyway."*

---

## Stat Block

> [!stat-block]
> ## Goblin
> *Small humanoid (goblinoid), neutral evil*
>
> ---
>
> **Armor Class** 15 (leather armor, shield)
> **Hit Points** 7 (2d6)
> **Speed** 30 ft.
>
> ---
>
> | STR | DEX | CON | INT | WIS | CHA |
> |:---:|:---:|:---:|:---:|:---:|:---:|
> | 8 (−1) | 14 (+2) | 10 (+0) | 10 (+0) | 8 (−1) | 8 (−1) |
>
> ---
>
> **Skills** Stealth +6
> **Senses** Darkvision 60 ft., passive Perception 9
> **Languages** Common, Goblin
> **Challenge** 1/4 (50 XP)
>
> ---
>
> ***Nimble Escape.*** The goblin can take the Disengage or Hide action as a bonus action on each of its turns.
>
> ### Actions
>
> ***Scimitar.*** *Melee Weapon Attack:* +4 to hit, reach 5 ft., one target. *Hit:* 5 (1d6 + 2) slashing damage.
>
> ***Shortbow.*** *Ranged Weapon Attack:* +4 to hit, range 80/320 ft., one target. *Hit:* 5 (1d6 + 2) piercing damage.

---

## Spell Description

### Fireball
*3rd-level evocation*

**Casting Time:** 1 action
**Range:** 150 feet
**Components:** V, S, M (a tiny ball of bat guano and sulfur)
**Duration:** Instantaneous

A bright streak flashes from your pointing finger to a point you choose within range and then blossoms with a low roar into an explosion of flame. Each creature in a 20-foot-radius sphere centered on that point must make a Dexterity saving throw.

| Level | Damage |
|---|---|
| 3rd | 8d6 fire |
| 4th | 9d6 fire |
| 5th | 10d6 fire |
| 6th | 11d6 fire |

---

## Magic Item

> [!magic-item]
> ### Cloak of Elvenkind
> *Wondrous item, uncommon (requires attunement)*
>
> While you wear this cloak with its hood up, Wisdom (Perception) checks made to see you have disadvantage, and you have advantage on Dexterity (Stealth) checks made to hide, as the cloak's color shifts to camouflage you. Pulling the hood up or down requires an action.

---

## Encounter Table

| d8  | Encounter                                         |
| :-: | ------------------------------------------------- |
|  1  | 1d4 Goblins                                       |
|  2  | 1 Hobgoblin Captain + 2 Hobgoblins                |
|  3  | 1d6 Giant Rats                                    |
|  4  | 1 Bandit Captain + 1d4 Bandits                    |
|  5  | 1 Owlbear                                         |
|  6  | 2 Ogres                                           |
|  7  | 1 Young Green Dragon                              |
|  8  | Roll twice, both encounters arrive simultaneously |
{.stat-block}

---

## Adventure Hook

> [!warning] The Missing Merchant
> **Urgency:** High
> **Reward:** 500 gp + information
>
> Aldric Thorne, a wealthy spice merchant, has not returned from his weekly trip to the outlying farms. His wife Marta has offered a substantial reward for his safe return — or at minimum, information about his fate.
>
> The party can learn from locals that Aldric was last seen heading toward **Millhaven**, a small farming village three hours east on the old trade road.

---

## Two-Column Content Candidate

The following content is intended to demonstrate the two-column D&D layout (implemented in Issue #46):

### Monsters of the Darkwood

**Blightbat** — These disease-carrying creatures roost in the upper canopy of the Darkwood and hunt at dusk. Their bite carries a slow-acting fever that drains Constitution over several days.

**Thornhulk** — A massive plant creature that uproots itself to defend its territory. The Thornhulk's body is covered in razor-sharp thorns that damage attackers who strike it with unarmed or natural weapon attacks.

**Mirewalker** — An undead spirit that haunts the bogs at the forest's edge. It appears as a pale humanoid figure just below the water's surface and attempts to lure the living to their drowning deaths.

**Ashwolf** — A wolf infused with necrotic energy. Its grey-white coat seems to absorb light, and its howl causes nearby animals to flee in terror. A pack of Ashwolves is one of the most feared encounters in the Darkwood.

---

## Wide Stat Block — `[!stat-block-wide]`

Tests Issue #47. This block must span **both columns** of the D&D theme's
two-column body, and must **not** force a page break.

> [!stat-block-wide]
> ## Owlbear
> *Large monstrosity, unaligned*
>
> ---
>
> **Armor Class** 13 (natural armor)
> **Hit Points** 59 (7d10 + 21)
> **Speed** 40 ft.
>
> ---
>
> | STR | DEX | CON | INT | WIS | CHA |
> |:---:|:---:|:---:|:---:|:---:|:---:|
> | 20 (+5) | 12 (+1) | 17 (+3) | 3 (−4) | 12 (+1) | 7 (−2) |
>
> ---
>
> **Skills** Perception +3
> **Senses** Darkvision 60 ft., passive Perception 13
> **Languages** —
> **Challenge** 3 (700 XP)
>
> ---
>
> ***Keen Sight and Smell.*** The owlbear has advantage on Wisdom (Perception) checks that rely on sight or smell.
>
> ### Actions
>
> ***Multiattack.*** The owlbear makes two attacks: one with its beak and one with its claws.
>
> ***Beak.*** *Melee Weapon Attack:* +7 to hit, reach 5 ft., one target. *Hit:* 10 (1d10 + 5) piercing damage.
>
> ***Claws.*** *Melee Weapon Attack:* +7 to hit, reach 5 ft., one target. *Hit:* 14 (2d8 + 5) slashing damage.

This paragraph sits immediately after the wide stat block. If the page-break fix
landed, it stays on the **same page** — the wide block should not have pushed
anything onto a new one.

---

## Explicit Page Break — `{.page-break}`

The divider below carries a `{.page-break}` annotation. Everything after it
should begin on a **fresh page** in the exported PDF.

---
{.page-break}

## After the Page Break

This heading must land at the top of a new page in the PDF. The preview
approximates breaks in JavaScript, so if the preview and the PDF disagree here,
trust the PDF — that is the real print engine.
