import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

console.warn("§a[Стив] Скрипт загружен!");

const STEVE_ID = "myaddon:steve_helper";
const WAND_NAME = "§dВолшебная палочка";
const PICKAXE_NAME = "§bВолшебная кирка";
const FOOD_WAND_NAME = "§aВолшебная палочка для еды";
const WOOD_WAND_NAME = "§6Волшебная палочка для дерева";
const WOOD_WAND_ID = "minecraft:blaze_rod";

const BREAK_DURATION = 1200;
const FX_INTERVAL = 120;
const CHOP_DURATION = 800;
const MAX_FOOD = 5;
const MAX_WOOD = 10;
const ANIMAL_SPAWN_INTERVAL_TICKS = 3 * 60 * 20;
const NO_MOB_TIMEOUT = 15000;
const MOB_SEARCH_RADIUS = 120;
const LOG_SEARCH_RADIUS = 12;
const LOG_NEAR_RADIUS = 6;
const SEARCH_COOLDOWN_MS = 1500;
const FOLLOW_DURATION_MS = 45000;
const PILLAR_COOLDOWN_MS = 400;
const MENU_COOLDOWN_MS = 2000;

const FOOD_MOBS = [
  "minecraft:pig", "minecraft:cow", "minecraft:sheep",
  "minecraft:chicken", "minecraft:rabbit"
];

const FOOD_DROPS = {
  "minecraft:pig": "minecraft:porkchop",
  "minecraft:cow": "minecraft:beef",
  "minecraft:sheep": "minecraft:mutton",
  "minecraft:chicken": "minecraft:chicken",
  "minecraft:rabbit": "minecraft:rabbit"
};

const LOG_TYPES = [
  "minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log",
  "minecraft:jungle_log", "minecraft:acacia_log", "minecraft:dark_oak_log",
  "minecraft:mangrove_log", "minecraft:cherry_log", "minecraft:pale_oak_log"
];

const HAND_DROP = {
  "minecraft:grass_block": "minecraft:dirt",
  "minecraft:dirt": "minecraft:dirt",
  "minecraft:coarse_dirt": "minecraft:dirt",
  "minecraft:podzol": "minecraft:dirt",
  "minecraft:mycelium": "minecraft:dirt",
  "minecraft:rooted_dirt": "minecraft:dirt",
  "minecraft:mud": "minecraft:mud",
  "minecraft:sand": "minecraft:sand",
  "minecraft:red_sand": "minecraft:red_sand",
  "minecraft:gravel": "minecraft:gravel",
  "minecraft:clay": "minecraft:clay_ball",
  "minecraft:crafting_table": "minecraft:crafting_table",
  "minecraft:bookshelf": "minecraft:book",
  "minecraft:chest": "minecraft:chest",
  "minecraft:trapped_chest": "minecraft:trapped_chest",
  "minecraft:torch": "minecraft:torch",
  "minecraft:redstone_torch": "minecraft:redstone_torch",
  "minecraft:pumpkin": "minecraft:pumpkin",
  "minecraft:carved_pumpkin": "minecraft:carved_pumpkin",
  "minecraft:jack_o_lantern": "minecraft:jack_o_lantern",
  "minecraft:melon": "minecraft:melon_slice",
  "minecraft:sugar_cane": "minecraft:sugar_cane",
  "minecraft:cactus": "minecraft:cactus",
  "minecraft:bamboo": "minecraft:bamboo",
  "minecraft:wheat": "minecraft:wheat",
  "minecraft:carrots": "minecraft:carrot",
  "minecraft:potatoes": "minecraft:potato",
  "minecraft:beetroots": "minecraft:beetroot",
  "minecraft:brown_mushroom": "minecraft:brown_mushroom",
  "minecraft:red_mushroom": "minecraft:red_mushroom",
  "minecraft:crimson_fungus": "minecraft:crimson_fungus",
  "minecraft:warped_fungus": "minecraft:warped_fungus",
  "minecraft:poppy": "minecraft:poppy",
  "minecraft:dandelion": "minecraft:dandelion",
  "minecraft:blue_orchid": "minecraft:blue_orchid",
  "minecraft:allium": "minecraft:allium",
  "minecraft:azure_bluet": "minecraft:azure_bluet",
  "minecraft:red_tulip": "minecraft:red_tulip",
  "minecraft:orange_tulip": "minecraft:orange_tulip",
  "minecraft:white_tulip": "minecraft:white_tulip",
  "minecraft:pink_tulip": "minecraft:pink_tulip",
  "minecraft:oxeye_daisy": "minecraft:oxeye_daisy",
  "minecraft:cornflower": "minecraft:cornflower",
  "minecraft:lily_of_the_valley": "minecraft:lily_of_the_valley",
  "minecraft:sunflower": "minecraft:sunflower",
  "minecraft:lilac": "minecraft:lilac",
  "minecraft:rose_bush": "minecraft:rose_bush",
  "minecraft:peony": "minecraft:peony",
  "minecraft:torchflower": "minecraft:torchflower",
  "minecraft:pitcher_plant": "minecraft:pitcher_plant"
};

const PLANKS = [
  "minecraft:oak_planks", "minecraft:spruce_planks", "minecraft:birch_planks",
  "minecraft:jungle_planks", "minecraft:acacia_planks", "minecraft:dark_oak_planks",
  "minecraft:mangrove_planks", "minecraft:cherry_planks", "minecraft:bamboo_planks",
  "minecraft:crimson_planks", "minecraft:warped_planks"
];
const WOOLS = [
  "minecraft:white_wool", "minecraft:orange_wool", "minecraft:magenta_wool",
  "minecraft:light_blue_wool", "minecraft:yellow_wool", "minecraft:lime_wool",
  "minecraft:pink_wool", "minecraft:gray_wool", "minecraft:light_gray_wool",
  "minecraft:cyan_wool", "minecraft:purple_wool", "minecraft:blue_wool",
  "minecraft:brown_wool", "minecraft:green_wool", "minecraft:red_wool",
  "minecraft:black_wool"
];

for (const id of LOG_TYPES) HAND_DROP[id] = id;
for (const id of PLANKS) HAND_DROP[id] = id;
for (const id of WOOLS) HAND_DROP[id] = id;

function getHandDrop(typeId) {
  return HAND_DROP[typeId] || null;
}

const steveTasks = new Map();
const steveStuck = new Map();
const sneakCooldowns = new Map();
const lastClick = new Map();
const lastMenuOpen = new Map();
let firstAnimalsSpawned = false;

function stopNavigation(steve) {
  try {
    if (typeof steve.navigateTo === "function") {
      steve.navigateTo(steve.location);
    }
  } catch (e) {}
}

function setAttacking(steve, value) {
  try {
    if (typeof steve.setProperty === "function") {
      steve.setProperty("is_attacking", !!value);
    }
  } catch (e) {}
}

function playAttack(steve) {
  try {
    if (typeof steve.playAnimation === "function") {
      steve.playAnimation("animation.steve_helper.attack");
    }
  } catch (e) {}
}

function stopAttack(steve) {
  try {
    if (typeof steve.stopAnimation === "function") {
      steve.stopAnimation("animation.steve_helper.attack");
    }
  } catch (e) {}
}

function getTargetBlock(player) {
  try {
    const dim = player.dimension;
    const view = player.getViewDirection();
    const head = typeof player.getHeadLocation === "function"
      ? player.getHeadLocation()
      : { x: player.location.x, y: player.location.y + 1.6, z: player.location.z };

    const px = Math.floor(player.location.x);
    const py = Math.floor(player.location.y);
    const pz = Math.floor(player.location.z);

    try {
      if (typeof dim.getBlockFromRay === "function") {
        const hit = dim.getBlockFromRay(head, view, {
          maxDistance: 20,
          includeLiquidBlocks: false,
          includePassableBlocks: false
        });
        if (hit && hit.block) {
          const b = hit.block;
          if (!(b.y < py && b.x === px && b.z === pz)) return b;
        }
      }
    } catch (e) {}

    for (let i = 0.25; i <= 20; i += 0.25) {
      const x = Math.floor(head.x + view.x * i);
      const y = Math.floor(head.y + view.y * i);
      const z = Math.floor(head.z + view.z * i);
      const b = dim.getBlock({ x, y, z });
      if (!b) continue;
      if (b.typeId === "minecraft:air") continue;
      if (b.typeId === "minecraft:water" || b.typeId === "minecraft:lava") continue;
      if (b.isSolid === false) continue;
      if (y < py && x === px && z === pz) continue;
      return b;
    }
  } catch (e) {}
  return null;
}

function lookAtSafe(steve, loc) {
  try {
    if (typeof steve.lookAt === "function") {
      steve.lookAt(loc);
      return true;
    }
  } catch (e) {}
  return false;
}

function faceTarget(steve, x, z) {
  const dx = x - steve.location.x;
  const dz = z - steve.location.z;
  if (Math.abs(dx) + Math.abs(dz) < 0.01) return;
  const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
  try {
    steve.setRotation({ x: 0, y: yaw });
    return;
  } catch (e) {}
  try {
    steve.teleport(steve.location, { rotation: { x: 0, y: yaw } });
  } catch (e) {}
}

function giveIfMissing(player, typeId, nameTag, lore) {
  try {
    const inv = player.getComponent("inventory").container;
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it && it.typeId === typeId && it.nameTag === nameTag) return;
    }
    const item = new ItemStack(typeId, 1);
    item.nameTag = nameTag;
    item.setLore(lore);
    inv.addItem(item);
  } catch (e) {}
}

function findSpawnY(dim, x, z, baseY) {
  for (let y = baseY + 6; y >= baseY - 12; y--) {
    const below = dim.getBlock({ x, y: y - 1, z });
    const at = dim.getBlock({ x, y, z });
    if (!below || !at) continue;
    if (at.typeId !== "minecraft:air") continue;
    if (below.typeId === "minecraft:air") continue;
    if (below.typeId === "minecraft:water" || below.typeId === "minecraft:lava") continue;
    if (below.isSolid === false) continue;
    return y;
  }
  return null;
}

function spawnFoodAnimalsNearPlayers() {
  try {
    for (const p of world.getPlayers()) {
      const dim = p.dimension;
      let count = 0;
      const ents = dim.getEntities({ location: p.location, maxDistance: 30 });
      for (const e of ents) {
        if (FOOD_MOBS.includes(e.typeId)) count++;
      }
      if (count >= 21) continue;

      const types = [
        "minecraft:cow", "minecraft:cow", "minecraft:cow", "minecraft:cow",
        "minecraft:pig", "minecraft:pig", "minecraft:pig"
      ];

      for (const t of types) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 8 + Math.random() * 10;
        const x = Math.floor(p.location.x + Math.cos(angle) * dist);
        const z = Math.floor(p.location.z + Math.sin(angle) * dist);
        const y = findSpawnY(dim, x, z, Math.floor(p.location.y));
        if (y === null) continue;
        try {
          dim.spawnEntity(t, { x: x + 0.5, y, z: z + 0.5 });
        } catch (e) {}
      }
    }
  } catch (e) {}
}

function hasObstacleAhead(steve, nx, nz) {
  if (Math.abs(nx) + Math.abs(nz) < 0.01) return false;
  try {
    const dim = steve.dimension;
    const px = Math.floor(steve.location.x + nx * 0.8);
    const pz = Math.floor(steve.location.z + nz * 0.8);
    const y = Math.floor(steve.location.y);
    const b1 = dim.getBlock({ x: px, y, z: pz });
    const b2 = dim.getBlock({ x: px, y: y + 1, z: pz });
    if (b1 && b2) {
      const solid1 = b1.typeId !== "minecraft:air" && b1.typeId !== "minecraft:water" && b1.typeId !== "minecraft:lava" && b1.isSolid !== false;
      const solid2 = b2.typeId !== "minecraft:air" && b2.typeId !== "minecraft:water" && b2.typeId !== "minecraft:lava" && b2.isSolid !== false;
      if (solid1 && !solid2) return true;
    }
  } catch (e) {}
  return false;
}

function pillarUp(steve, task, now) {
  if (now - (task.lastPillar || 0) < PILLAR_COOLDOWN_MS) return false;
  let onGround = true;
  try {
    if (typeof steve.isOnGround === "boolean") onGround = steve.isOnGround;
  } catch (e) {}
  if (onGround) return false;

  try {
    const dim = steve.dimension;
    const bx = Math.floor(steve.location.x);
    const by = Math.floor(steve.location.y);
    const bz = Math.floor(steve.location.z);
    const below = dim.getBlock({ x: bx, y: by - 1, z: bz });
    if (!below || below.typeId !== "minecraft:air") return false;
    below.setType("minecraft:dirt");
    task.lastPillar = now;
    return true;
  } catch (e) { return false; }
}

function tryJump(steve, nx, nz, hdist, dy, now, task) {
  let onGround = true;
  try {
    if (typeof steve.isOnGround === "boolean") onGround = steve.isOnGround;
  } catch (e) {}

  if (!onGround) {
    if (task && dy > 1.0) pillarUp(steve, task, now);
    return false;
  }

  let st = steveStuck.get(steve.id);
  if (!st) {
    steveStuck.set(steve.id, { x: steve.location.x, z: steve.location.z, t: now });
    return false;
  }
  if (now - st.t < 300) return false;

  const moved = Math.sqrt(
    Math.pow(steve.location.x - st.x, 2) + Math.pow(steve.location.z - st.z, 2)
  );
  st.x = steve.location.x;
  st.z = steve.location.z;
  st.t = now;

  const obstacle = hasObstacleAhead(steve, nx, nz);
  const needJump = obstacle || (dy > 0.5 && hdist < 6) || (moved < 0.4 && hdist > 1.5);

  if (needJump) {
    const hasDir = Math.abs(nx) + Math.abs(nz) > 0.01;
    try {
      steve.applyImpulse({
        x: hasDir ? nx * 0.1 : 0,
        y: 0.55,
        z: hasDir ? nz * 0.1 : 0
      });
    } catch (e) {}
    return true;
  }
  return false;
}

function moveToward(steve, tx, ty, tz, task, now) {
  const dx = tx - steve.location.x;
  const dz = tz - steve.location.z;
  const dy = ty - steve.location.y;
  const hdist = Math.sqrt(dx * dx + dz * dz);

  if (!lookAtSafe(steve, { x: tx, y: ty + 1.2, z: tz })) {
    faceTarget(steve, tx, tz);
  }

  let curSpeed = 0;
  try {
    const v = steve.getVelocity();
    curSpeed = Math.sqrt(v.x * v.x + v.z * v.z);
  } catch (e) {}

  const nx = hdist > 0.001 ? dx / hdist : 0;
  const nz = hdist > 0.001 ? dz / hdist : 0;

  const jumped = tryJump(steve, nx, nz, hdist, dy, now, task);

  if (!jumped && curSpeed < 0.35 && hdist > 0.001) {
    try {
      steve.applyImpulse({ x: nx * 0.08, y: 0, z: nz * 0.08 });
    } catch (e) {}
  }

  if (now - (task.lastDust || 0) > 200 && curSpeed > 0.03) {
    task.lastDust = now;
    try {
      steve.dimension.spawnParticle("minecraft:basic_smoke_particle", {
        x: steve.location.x + (Math.random() - 0.5) * 0.4,
        y: steve.location.y + 0.1,
        z: steve.location.z + (Math.random() - 0.5) * 0.4
      });
    } catch (e) {}
  }

  return hdist;
}

function cleanupFoodDrops(dim, loc, dropId) {
  if (!dropId) return;
  try {
    const ents = dim.getEntities({ location: loc, maxDistance: 6, type: "minecraft:item" });
    for (const it of ents) {
      let ic = null;
      try { ic = it.getComponent("minecraft:item"); } catch (e) {}
      if (!ic) {
        try { ic = it.getComponent("item"); } catch (e) {}
      }
      if (!ic || !ic.itemStack) continue;
      if (ic.itemStack.typeId === dropId) {
        try { it.remove(); } catch (e) {}
      }
    }
  } catch (e) {}
}

function findNearestMob(dim, center, radius) {
  try {
    const ents = dim.getEntities({ location: center, maxDistance: radius });
    let best = null;
    let bestD = 1e9;
    for (const e of ents) {
      if (!FOOD_MOBS.includes(e.typeId)) continue;
      const d = Math.sqrt(
        Math.pow(e.location.x - center.x, 2) +
        Math.pow(e.location.z - center.z, 2)
      );
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  } catch (e) {}
  return null;
}

function findNearestLog(dim, center, radius) {
  try {
    const cx = Math.floor(center.x);
    const cy = Math.floor(center.y);
    const cz = Math.floor(center.z);
    const r = Math.floor(radius);
    let best = null;
    let bestD = 1e9;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const dist2 = dx * dx + dz * dz;
        if (dist2 > r * r) continue;
        for (let dy = 6; dy >= -6; dy--) {
          const b = dim.getBlock({ x: cx + dx, y: cy + dy, z: cz + dz });
          if (!b) continue;
          if (!LOG_TYPES.includes(b.typeId)) continue;
          const d = dist2 + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = { x: cx + dx, y: cy + dy, z: cz + dz, type: b.typeId };
          }
        }
      }
    }
    return best;
  } catch (e) {}
  return null;
}

function startWoodTask(player, steve) {
  stopNavigation(steve);
  setAttacking(steve, false);
  stopAttack(steve);
  steveStuck.delete(steve.id);
  steveTasks.set(steve.id, {
    type: "wood",
    phase: "search",
    woodList: [],
    targetLog: null,
    logType: null,
    lastHit: 0,
    lastDust: 0,
    lastSearchTime: 0,
    lastPillar: 0,
    playerId: player.id,
    attackingSet: false
  });
  player.sendMessage("§6[Стив] Иду искать дерево!");
}

function startFoodTask(player, steve, now) {
  stopNavigation(steve);
  setAttacking(steve, false);
  stopAttack(steve);
  steveStuck.delete(steve.id);
  steveTasks.set(steve.id, {
    type: "food",
    phase: "hunt",
    foodList: [],
    huntTargetId: null,
    huntTargetType: null,
    lastHit: 0,
    lastTargetTime: now,
    lastMobSearch: 0,
    lastPillar: 0,
    playerId: player.id,
    attackingSet: false,
    lastDust: 0,
    lastCleanup: 0,
    lastMobPos: null
  });
  player.sendMessage("§a[Стив] Иду искать еду!");
}

function startFollowTask(player, steve, now) {
  stopNavigation(steve);
  setAttacking(steve, false);
  stopAttack(steve);
  steveStuck.delete(steve.id);
  steveTasks.set(steve.id, {
    type: "follow",
    phase: "follow",
    followUntil: now + FOLLOW_DURATION_MS,
    playerId: player.id,
    lastDust: 0,
    lastPillar: 0,
    attackingSet: false
  });
  player.sendMessage("§b[Стив] Следую за тобой! (45 сек)");
}

function getSteveStatus(steve) {
  if (!steveTasks.has(steve.id)) return "§aСвободен";
  const t = steveTasks.get(steve.id);
  if (t.type === "wood") return "§6Рубит дерево";
  if (t.type === "food") return "§eИщет еду";
  if (t.type === "follow") return "§bСледует за тобой";
  if (t.type === "break") return "§bЛомает блок";
  if (t.type === "walk") return "§bИдёт к цели";
  return "§fЗанят";
}

function openSteveMenu(player, steve) {
  try {
    const now = Date.now();
    const last = lastMenuOpen.get(player.id) || 0;
    if (now - last < MENU_COOLDOWN_MS) return;
    lastMenuOpen.set(player.id, now);

    let health = 40;
    try {
      const hc = steve.getComponent("health");
      if (hc) health = Math.floor(hc.currentValue);
    } catch (e) {}

    const status = getSteveStatus(steve);
    const loc = steve.location;
    const coords = `§7X=${Math.floor(loc.x)} §7Y=${Math.floor(loc.y)} §7Z=${Math.floor(loc.z)}`;

    const body =
      "§7§m──────────────────────────\n" +
      "§fСтатус: " + status + "\n" +
      "§fЗдоровье: §c" + health + " ❤\n" +
      "§fПозиция: " + coords + "\n" +
      "§7§m──────────────────────────\n" +
      "§e§lДействия:\n" +
      "§7• §a🌲 Рубить деревья §7— Стив найдёт дерево, нарубит 10 брёвен и принесёт\n" +
      "§7• §e🍖 Найти еду §7— Стив убьёт животных и принесёт 5 еды\n" +
      "§7• §b🏃 Идти за мной §7— следует за тобой 45 секунд\n" +
      "§7§m──────────────────────────\n" +
      "§8(нажми на кнопку ниже)";

    const form = new ActionFormData()
      .title("§l§6✦ Стив-Помощник ✦")
      .body(body)
      .button("§l§a🌲  РУБИТЬ ДЕРЕВЬЯ")
      .button("§l§e🍖  НАЙТИ ЕДУ")
      .button("§l§b🏃  ИДИ ЗА МНОЙ (45с)")
      .button("§l§c✖  ЗАКРЫТЬ");

    form.show(player).then((response) => {
      if (response.canceled) return;
      const sel = response.selection;
      const n = Date.now();
      if (sel === 0) startWoodTask(player, steve);
      else if (sel === 1) startFoodTask(player, steve, n);
      else if (sel === 2) startFollowTask(player, steve, n);
    }).catch(() => {});
  } catch (e) {}
}

world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;

  system.run(() => {
    player.sendMessage("§a[Стив] Мод загружен!");
    try {
      for (const dimId of ["overworld", "nether", "the_end"]) {
        try {
          const d = world.getDimension(dimId);
          for (const old of d.getEntities({ type: STEVE_ID })) {
            try { old.remove(); } catch (e) {}
          }
        } catch (e) {}
      }
      steveTasks.clear();
      steveStuck.clear();
      lastClick.clear();

      const dim = player.dimension;
      let steve;
      try {
        steve = dim.spawnEntity(STEVE_ID, {
          x: player.location.x + 1,
          y: player.location.y,
          z: player.location.z + 1
        });
      } catch (e) {
        steve = dim.spawnEntity(STEVE_ID, player.location);
      }
      steve.nameTag = "§aСтив-Помощник";
      setAttacking(steve, false);

      giveIfMissing(player, "minecraft:stick", WAND_NAME, ["§7ПКМ по блоку — Стив идёт туда"]);
      giveIfMissing(player, "minecraft:diamond_pickaxe", PICKAXE_NAME, ["§7ПКМ по блоку — Стив ломает его"]);
      giveIfMissing(player, "minecraft:carrot_on_a_stick", FOOD_WAND_NAME, ["§7ПКМ — Стив идёт добывать еду"]);
      giveIfMissing(player, WOOD_WAND_ID, WOOD_WAND_NAME, ["§7ПКМ — Стив идёт рубить дерево"]);
      player.sendMessage("§d[Стив] Ты получил Волшебные палочки и кирку!");
      player.sendMessage("§e[Стив] Кликни по Стиву или присядь рядом с ним с пустой рукой — откроется меню!");

      if (!firstAnimalsSpawned) {
        firstAnimalsSpawned = true;
        system.runTimeout(() => spawnFoodAnimalsNearPlayers(), 60);
      }
    } catch (e) {
      player.sendMessage("§c[Ошибка] " + e.message);
    }
  });
});

world.afterEvents.playerInteractWithEntity.subscribe((eventData) => {
  try {
    const player = eventData.player;
    const entity = eventData.target;
    if (!entity || entity.typeId !== STEVE_ID) return;
    openSteveMenu(player, entity);
  } catch (e) {}
});

function handleToolUse(player, item, providedBlock = null) {
  if (!item) return false;

  const isWand = item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME;
  const isPick = item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME;
  const isFoodWand = item.typeId === "minecraft:carrot_on_a_stick" && item.nameTag === FOOD_WAND_NAME;
  const isWoodWand = item.typeId === WOOD_WAND_ID && item.nameTag === WOOD_WAND_NAME;
  if (!isWand && !isPick && !isFoodWand && !isWoodWand) return false;

  const now = Date.now();
  const last = lastClick.get(player.id) || 0;
  if (now - last < 300) return true;
  lastClick.set(player.id, now);

  const steves = player.dimension.getEntities({
    location: player.location,
    maxDistance: 50,
    type: STEVE_ID
  });
  if (steves.length === 0) {
    player.sendMessage("§c[Стив] Стив не найден рядом!");
    return true;
  }

  let steve = steves[0];
  let best = 1e9;
  for (const s of steves) {
    const d = Math.sqrt(
      Math.pow(s.location.x - player.location.x, 2) +
      Math.pow(s.location.z - player.location.z, 2)
    );
    if (d < best) { best = d; steve = s; }
  }

  if (isFoodWand) {
    startFoodTask(player, steve, now);
    return true;
  }

  if (isWoodWand) {
    startWoodTask(player, steve);
    return true;
  }

  const block = providedBlock || getTargetBlock(player);
  if (!block || block.typeId === "minecraft:air") {
    player.sendMessage("§c[Стив] Не вижу блок перед тобой!");
    return true;
  }

  const bx = block.x ?? block.location?.x;
  const by = block.y ?? block.location?.y;
  const bz = block.z ?? block.location?.z;
  if (bx === undefined || by === undefined || bz === undefined) return true;

  if (isPick) {
    const dropId = getHandDrop(block.typeId);
    if (!dropId) {
      player.sendMessage("§c[Стив] Этот блок нельзя добыть рукой — не буду ломать!");
      return true;
    }
  }

  stopNavigation(steve);
  try { steve.clearVelocity(); } catch (e) {}
  setAttacking(steve, false);
  stopAttack(steve);
  steveStuck.delete(steve.id);

  steveTasks.set(steve.id, {
    type: isWand ? "walk" : "break",
    x: bx + 0.5,
    y: by + 1,
    z: bz + 0.5,
    blockPos: { x: bx, y: by, z: bz },
    dropType: isPick ? getHandDrop(block.typeId) : null,
    phase: "move",
    lastLock: 0,
    lastPillar: 0,
    attackingSet: false,
    playerId: player.id,
    brokenType: null,
    lastDust: 0
  });

  if (isWand) {
    player.sendMessage(`§a[Стив] Иду к X=${bx}, Y=${by}, Z=${bz}`);
  } else {
    player.sendMessage(`§b[Стив] Иду ломать ${block.typeId.replace("minecraft:", "")} (${bx}, ${by}, ${bz})`);
  }
  return true;
}

world.afterEvents.playerInteractWithBlock.subscribe((e) => {
  try { handleToolUse(e.player, e.itemStack, e.block); } catch (e) {}
});

world.afterEvents.itemUse.subscribe((e) => {
  try { handleToolUse(e.source, e.itemStack, null); } catch (e) {}
});

system.runInterval(() => {
  try {
    const players = world.getPlayers();
    const now = Date.now();

    for (const p of players) {
      const inv = p.getComponent("inventory");
      if (!inv) continue;
      const item = inv.container.getItem(p.selectedSlotIndex);
      if (!p.isSneaking) continue;

      const isTool = item && (
        (item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME) ||
        (item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME) ||
        (item.typeId === "minecraft:carrot_on_a_stick" && item.nameTag === FOOD_WAND_NAME) ||
        (item.typeId === WOOD_WAND_ID && item.nameTag === WOOD_WAND_NAME)
      );

      if (isTool) {
        const last = sneakCooldowns.get(p.id) || 0;
        if (now - last > 2000) {
          sneakCooldowns.set(p.id, now);
          handleToolUse(p, item, null);
        }
      } else {
        const steves = p.dimension.getEntities({
          location: p.location,
          maxDistance: 6,
          type: STEVE_ID
        });
        if (steves.length > 0) {
          openSteveMenu(p, steves[0]);
        }
      }
    }

    const seen = new Set();
    for (const p of players) {
      for (const steve of p.dimension.getEntities({ type: STEVE_ID })) {
        if (seen.has(steve.id)) continue;
        seen.add(steve.id);

        if (!steveTasks.has(steve.id)) continue;
        const task = steveTasks.get(steve.id);

        if (task.type === "follow") {
          if (now >= task.followUntil) {
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            try { steve.clearVelocity(); } catch (e) {}
            if (p.id === task.playerId) p.sendMessage("§b[Стив] Хватит, я отстал.");
            continue;
          }

          let targetPlayer = null;
          if (task.playerId) {
            for (const pl of players) {
              if (pl.id === task.playerId) { targetPlayer = pl; break; }
            }
          }
          if (!targetPlayer) targetPlayer = p;
          if (targetPlayer.dimension.id !== steve.dimension.id) targetPlayer = p;

          const px = targetPlayer.location.x;
          const py = targetPlayer.location.y;
          const pz = targetPlayer.location.z;
          const dx = px - steve.location.x;
          const dz = pz - steve.location.z;
          const hdist = Math.sqrt(dx * dx + dz * dz);

          if (hdist > 4) {
            moveToward(steve, px, py, pz, task, now);
          } else {
            if (!lookAtSafe(steve, targetPlayer.location)) {
              faceTarget(steve, px, pz);
            }
            try { steve.clearVelocity(); } catch (e) {}
          }
          continue;
        }

        if (task.type === "food" && task.phase === "hunt") {
          let mob = null;
          if (task.huntTargetId) {
            try { mob = world.getEntity(task.huntTargetId); } catch (e) {}
            if (mob) {
              try {
                const hp = mob.getComponent("health");
                if (!hp || hp.currentValue <= 0) mob = null;
              } catch (e) { mob = null; }
            }
          }

          if (!mob && task.huntTargetType) {
            const food = FOOD_DROPS[task.huntTargetType];
            if (food) {
              task.foodList.push(food);
              const oldPos = task.lastMobPos || steve.location;
              system.runTimeout(() => cleanupFoodDrops(p.dimension, oldPos, food), 5);
            }
            task.huntTargetType = null;
            task.huntTargetId = null;
            task.attackingSet = false;
            setAttacking(steve, false);
            stopAttack(steve);
            task.lastTargetTime = now;
            task.lastMobSearch = 0;
            if (task.foodList.length >= MAX_FOOD) {
              task.phase = "return_food";
              steveStuck.delete(steve.id);
              if (p.id === task.playerId) p.sendMessage("§a[Стив] Собрал 5 еды! Иду к тебе.");
              continue;
            }
          }

          if (!mob) {
            let searched = false;
            if (now - (task.lastMobSearch || 0) > SEARCH_COOLDOWN_MS) {
              task.lastMobSearch = now;
              searched = true;
              mob = findNearestMob(p.dimension, steve.location, MOB_SEARCH_RADIUS);
              if (mob) {
                task.huntTargetId = mob.id;
                task.huntTargetType = mob.typeId;
                task.lastTargetTime = now;
              }
            }
            if (!mob) {
              if (searched && task.foodList.length > 0) {
                task.phase = "return_food";
                steveStuck.delete(steve.id);
                if (p.id === task.playerId) p.sendMessage(`§a[Стив] Добыл ${task.foodList.length} еды. Больше животных нет — иду к тебе.`);
                continue;
              }
              if (searched && now - task.lastTargetTime > NO_MOB_TIMEOUT) {
                task.phase = "return_food";
                steveStuck.delete(steve.id);
                if (p.id === task.playerId) p.sendMessage(`§a[Стив] Не нашёл животных в радиусе ${MOB_SEARCH_RADIUS} блоков. Возвращаюсь.`);
                continue;
              }
              continue;
            }
          }

          const dxm = mob.location.x - steve.location.x;
          const dzm = mob.location.z - steve.location.z;
          const dym = mob.location.y - steve.location.y;
          const hdistM = Math.sqrt(dxm * dxm + dzm * dzm);
          task.lastMobPos = { x: mob.location.x, y: mob.location.y, z: mob.location.z };

          if (hdistM < 2.2) {
            if (!task.attackingSet) {
              task.attackingSet = true;
              setAttacking(steve, true);
              playAttack(steve);
              if (!lookAtSafe(steve, mob.location)) {
                faceTarget(steve, mob.location.x, mob.location.z);
              }
            }
            if (now - task.lastHit > 500) {
              task.lastHit = now;
              const mobType = task.huntTargetType || mob.typeId;
              const mobPos = { x: mob.location.x, y: mob.location.y, z: mob.location.z };
              try { mob.applyDamage(2); } catch (e) {}

              let dead = false;
              try {
                const hp = mob.getComponent("health");
                if (!hp || hp.currentValue <= 0) dead = true;
              } catch (e) { dead = true; }

              if (dead) {
                const food = FOOD_DROPS[mobType];
                if (food) {
                  task.foodList.push(food);
                  system.runTimeout(() => cleanupFoodDrops(p.dimension, mobPos, food), 5);
                }
                task.huntTargetId = null;
                task.huntTargetType = null;
                task.attackingSet = false;
                setAttacking(steve, false);
                stopAttack(steve);
                task.lastTargetTime = now;
                task.lastMobSearch = 0;
                if (task.foodList.length >= MAX_FOOD) {
                  task.phase = "return_food";
                  steveStuck.delete(steve.id);
                  if (p.id === task.playerId) p.sendMessage("§a[Стив] Собрал 5 еды! Иду к тебе.");
                }
              }
            }
          } else {
            if (task.attackingSet) {
              task.attackingSet = false;
              setAttacking(steve, false);
              stopAttack(steve);
            }
            moveToward(steve, mob.location.x, mob.location.y, mob.location.z, task, now);
          }

          if (now - (task.lastCleanup || 0) > 500 && task.foodList.length > 0) {
            task.lastCleanup = now;
            const unique = new Set(task.foodList);
            for (const fid of unique) {
              cleanupFoodDrops(p.dimension, steve.location, fid);
            }
          }
          continue;
        }

        if (task.type === "food" && task.phase === "return_food") {
          let targetPlayer = null;
          if (task.playerId) {
            for (const pl of players) {
              if (pl.id === task.playerId) { targetPlayer = pl; break; }
            }
          }
          if (!targetPlayer) targetPlayer = p;
          if (targetPlayer.dimension.id !== steve.dimension.id) targetPlayer = p;

          const px = targetPlayer.location.x;
          const py = targetPlayer.location.y;
          const pz = targetPlayer.location.z;
          const dx = px - steve.location.x;
          const dz = pz - steve.location.z;
          const hdist = Math.sqrt(dx * dx + dz * dz);

          if (hdist < 2.5) {
            for (const food of task.foodList) {
              try {
                const item = new ItemStack(food, 1);
                targetPlayer.dimension.spawnItem(item, {
                  x: targetPlayer.location.x,
                  y: targetPlayer.location.y + 0.5,
                  z: targetPlayer.location.z
                });
              } catch (e) {}
            }
            if (task.foodList.length > 0) {
              targetPlayer.sendMessage(`§a[Стив] Держи еду (${task.foodList.length} шт.)`);
            }
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            try { steve.clearVelocity(); } catch (e) {}
            continue;
          }

          moveToward(steve, px, py, pz, task, now);
          continue;
        }

        if (task.type === "wood" && task.phase === "search") {
          if (now - (task.lastSearchTime || 0) > SEARCH_COOLDOWN_MS) {
            task.lastSearchTime = now;
            const log = findNearestLog(p.dimension, steve.location, LOG_SEARCH_RADIUS);
            if (log) {
              task.targetLog = log;
              task.logType = log.type;
              task.phase = "move_log";
              continue;
            }
            if (task.woodList.length > 0) {
              task.phase = "return_wood";
              if (p.id === task.playerId) p.sendMessage(`§6[Стив] Добыл ${task.woodList.length} дерева. Больше деревьев нет — иду к тебе.`);
            } else {
              if (p.id === task.playerId) p.sendMessage(`§6[Стив] Не нашёл деревьев в радиусе ${LOG_SEARCH_RADIUS} блоков.`);
              steveTasks.delete(steve.id);
              steveStuck.delete(steve.id);
            }
          }
          continue;
        }

        if (task.type === "wood" && task.phase === "move_log") {
          const log = task.targetLog;
          if (!log) { task.phase = "search"; continue; }
          const b = p.dimension.getBlock(log);
          if (!b || !LOG_TYPES.includes(b.typeId)) {
            task.targetLog = null;
            task.phase = "search";
            continue;
          }
          const dx = log.x + 0.5 - steve.location.x;
          const dz = log.z + 0.5 - steve.location.z;
          const dy = log.y - steve.location.y;
          const hdist = Math.sqrt(dx * dx + dz * dz);
          if (hdist < 2.2 && Math.abs(dy) < 2.5) {
            stopNavigation(steve);
            try { steve.clearVelocity(); } catch (e) {}
            task.phase = "chop";
            task.chopStart = now;
            task.lastFx = 0;
            task.attackingSet = false;
            continue;
          }
          moveToward(steve, log.x + 0.5, log.y, log.z + 0.5, task, now);
          continue;
        }

        if (task.type === "wood" && task.phase === "chop") {
          const log = task.targetLog;
          const b = log ? p.dimension.getBlock(log) : null;
          if (!b || !LOG_TYPES.includes(b.typeId)) {
            if (task.attackingSet) {
              task.attackingSet = false;
              setAttacking(steve, false);
              stopAttack(steve);
            }
            task.targetLog = null;
            task.phase = "search";
            task.lastSearchTime = 0;
            continue;
          }

          if (!task.attackingSet) {
            task.attackingSet = true;
            setAttacking(steve, true);
            playAttack(steve);
            if (!lookAtSafe(steve, { x: log.x + 0.5, y: log.y + 0.5, z: log.z + 0.5 })) {
              faceTarget(steve, log.x + 0.5, log.z + 0.5);
            }
          }

          const elapsed = now - task.chopStart;
          const progress = Math.min(1, elapsed / CHOP_DURATION);

          if (now >= (task.lastFx || 0)) {
            task.lastFx = now + 150;
            try {
              p.dimension.spawnParticle("minecraft:basic_crit_particle", {
                x: log.x + 0.5, y: log.y + 0.5, z: log.z + 0.5
              });
            } catch (e) {}
            try {
              if (p) p.playSound("dig.wood", {
                location: { x: log.x + 0.5, y: log.y + 0.5, z: log.z + 0.5 },
                volume: 0.5, pitch: 0.8 + progress * 0.6
              });
            } catch (e) {}
          }

          if (elapsed >= CHOP_DURATION) {
            const logType = task.logType || b.typeId;
            try { b.setType("minecraft:air"); } catch (e) {}
            try {
              p.dimension.spawnParticle("minecraft:basic_smoke_particle", {
                x: log.x + 0.5, y: log.y + 0.5, z: log.z + 0.5
              });
            } catch (e) {}
            task.woodList.push(logType);
            task.attackingSet = false;
            setAttacking(steve, false);
            stopAttack(steve);

            if (task.woodList.length >= MAX_WOOD) {
              task.phase = "return_wood";
              task.targetLog = null;
              if (p.id === task.playerId) p.sendMessage("§6[Стив] Собрал 10 дерева! Иду к тебе.");
              continue;
            }

            const near = findNearestLog(p.dimension, { x: log.x, y: log.y, z: log.z }, LOG_NEAR_RADIUS);
            if (near && !(near.x === log.x && near.y === log.y && near.z === log.z)) {
              task.targetLog = near;
              task.logType = near.type;
              task.phase = "move_log";
            } else {
              task.targetLog = null;
              task.phase = "search";
              task.lastSearchTime = 0;
            }
            continue;
          }
          continue;
        }

        if (task.type === "wood" && task.phase === "return_wood") {
          let targetPlayer = null;
          if (task.playerId) {
            for (const pl of players) {
              if (pl.id === task.playerId) { targetPlayer = pl; break; }
            }
          }
          if (!targetPlayer) targetPlayer = p;
          if (targetPlayer.dimension.id !== steve.dimension.id) targetPlayer = p;

          const px = targetPlayer.location.x;
          const py = targetPlayer.location.y;
          const pz = targetPlayer.location.z;
          const dx = px - steve.location.x;
          const dz = pz - steve.location.z;
          const hdist = Math.sqrt(dx * dx + dz * dz);

          if (hdist < 2.5) {
            for (const wood of task.woodList) {
              try {
                const item = new ItemStack(wood, 1);
                targetPlayer.dimension.spawnItem(item, {
                  x: targetPlayer.location.x,
                  y: targetPlayer.location.y + 0.5,
                  z: targetPlayer.location.z
                });
              } catch (e) {}
            }
            if (task.woodList.length > 0) {
              targetPlayer.sendMessage(`§6[Стив] Держи дерево (${task.woodList.length} шт.)`);
            }
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            try { steve.clearVelocity(); } catch (e) {}
            continue;
          }

          moveToward(steve, px, py, pz, task, now);
          continue;
        }

        if (task.phase === "breaking") {
          const bp = task.blockPos;
          const block = steve.dimension.getBlock(bp);
          if (!block || block.typeId === "minecraft:air") {
            setAttacking(steve, false);
            stopAttack(steve);
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            continue;
          }

          stopNavigation(steve);
          try { steve.clearVelocity(); } catch (e) {}
          try {
            if (typeof steve.setRotation === "function") {
              steve.setRotation({ x: 0, y: task.lockYaw });
            }
          } catch (e) {}

          const ddx = steve.location.x - task.lockX;
          const ddz = steve.location.z - task.lockZ;
          if (Math.abs(ddx) > 0.05 || Math.abs(ddz) > 0.05) {
            try {
              steve.teleport(
                { x: task.lockX, y: task.lockY, z: task.lockZ },
                { rotation: { x: 0, y: task.lockYaw } }
              );
            } catch (e) {}
          }

          if (!task.attackingSet) {
            task.attackingSet = true;
            setAttacking(steve, true);
            playAttack(steve);
          }

          const elapsed = now - task.breakStart;
          const progress = Math.min(1, elapsed / BREAK_DURATION);

          if (now >= task.nextFx) {
            task.nextFx = now + FX_INTERVAL;
            const fx = bp.x + 0.15 + Math.random() * 0.7;
            const fy = bp.y + 0.15 + Math.random() * 0.7;
            const fz = bp.z + 0.15 + Math.random() * 0.7;
            try {
              steve.dimension.spawnParticle("minecraft:basic_crit_particle", { x: fx, y: fy, z: fz });
            } catch (e) {}
            try {
              steve.dimension.spawnParticle("minecraft:basic_smoke_particle", { x: fx, y: fy, z: fz });
            } catch (e) {}
            try {
              if (players[0]) {
                players[0].playSound("dig.stone", {
                  location: { x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5 },
                  volume: 0.45 + progress * 0.35,
                  pitch: 0.7 + progress * 0.7
                });
              }
            } catch (e) {}
          }

          if (elapsed >= BREAK_DURATION) {
            const rawType = block.typeId;
            const dropType = task.dropType || getHandDrop(rawType) || rawType;
            const name = rawType.replace("minecraft:", "");
            try { block.setType("minecraft:air"); } catch (e) {}
            try {
              steve.dimension.spawnParticle("minecraft:critical_hit_emitter", {
                x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5
              });
            } catch (e) {}
            setAttacking(steve, false);
            stopAttack(steve);
            if (players[0]) players[0].sendMessage(`§b[Стив] Сломал блок: ${name}. Несу тебе!`);
            task.phase = "returning";
            task.brokenType = dropType;
            try { steve.clearVelocity(); } catch (e) {}
            steveStuck.delete(steve.id);
            continue;
          }
          continue;
        }

        if (task.phase === "returning") {
          let targetPlayer = null;
          if (task.playerId) {
            for (const pl of players) {
              if (pl.id === task.playerId) { targetPlayer = pl; break; }
            }
          }
          if (!targetPlayer) targetPlayer = p;
          if (targetPlayer.dimension.id !== steve.dimension.id) targetPlayer = p;

          const px = targetPlayer.location.x;
          const py = targetPlayer.location.y;
          const pz = targetPlayer.location.z;
          const dx = px - steve.location.x;
          const dz = pz - steve.location.z;
          const hdist = Math.sqrt(dx * dx + dz * dz);

          if (hdist < 2.5) {
            if (task.brokenType) {
              const dropName = task.brokenType.replace("minecraft:", "");
              try {
                const item = new ItemStack(task.brokenType, 1);
                targetPlayer.dimension.spawnItem(item, {
                  x: targetPlayer.location.x,
                  y: targetPlayer.location.y + 0.5,
                  z: targetPlayer.location.z
                });
                targetPlayer.sendMessage(`§a[Стив] Держи: ${dropName}`);
              } catch (e) {
                try {
                  const item = new ItemStack(task.brokenType, 1);
                  targetPlayer.getComponent("inventory").container.addItem(item);
                  targetPlayer.sendMessage(`§a[Стив] Держи: ${dropName}`);
                } catch (e2) {}
              }
            }
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            try { steve.clearVelocity(); } catch (e) {}
            continue;
          }

          moveToward(steve, px, py, pz, task, now);
          continue;
        }

        if (task.type === "break") {
          const b = steve.dimension.getBlock(task.blockPos);
          if (!b || b.typeId === "minecraft:air") {
            stopNavigation(steve);
            try { steve.clearVelocity(); } catch (e) {}
            setAttacking(steve, false);
            stopAttack(steve);
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            continue;
          }
        }

        const dx = task.x - steve.location.x;
        const dz = task.z - steve.location.z;
        const dy = task.y - steve.location.y;
        const hdist = Math.sqrt(dx * dx + dz * dz);

        if (task.type === "walk" && hdist < 1.0 && Math.abs(dy) < 2) {
          stopNavigation(steve);
          try { steve.clearVelocity(); } catch (e) {}
          if (players[0]) players[0].sendMessage("§a[Стив] Пришёл к цели!");
          steveTasks.delete(steve.id);
          steveStuck.delete(steve.id);
          continue;
        }

        if (task.type === "break" && hdist < 1.8 && Math.abs(dy) < 2.5) {
          stopNavigation(steve);
          try { steve.clearVelocity(); } catch (e) {}

          const cx = task.blockPos.x + 0.5;
          const cz = task.blockPos.z + 0.5;
          let sx = steve.location.x - cx;
          let sz = steve.location.z - cz;
          const slen = Math.sqrt(sx * sx + sz * sz);
          if (slen < 0.01) { sx = 1; sz = 0; }
          else { sx /= slen; sz /= slen; }

          const lockX = cx + sx * 1.15;
          const lockZ = cz + sz * 1.15;
          const lockY = steve.location.y;
          const yaw = Math.atan2(-(cx - lockX), (cz - lockZ)) * 180 / Math.PI;

          task.lockX = lockX;
          task.lockY = lockY;
          task.lockZ = lockZ;
          task.lockYaw = yaw;
          task.lastLock = 0;
          task.attackingSet = false;
          task.phase = "breaking";
          task.breakStart = now;
          task.nextFx = 0;

          try {
            steve.teleport({ x: lockX, y: lockY, z: lockZ }, { rotation: { x: 0, y: yaw } });
          } catch (e) {}
          continue;
        }

        moveToward(steve, task.x, task.y, task.z, task, now);
      }
    }
  } catch (e) {}
}, 2);

system.runInterval(spawnFoodAnimalsNearPlayers, ANIMAL_SPAWN_INTERVAL_TICKS);
