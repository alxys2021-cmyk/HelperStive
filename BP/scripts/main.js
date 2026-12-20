import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен!");

const STEVE_ID = "myaddon:steve_helper";
const WAND_NAME = "§dВолшебная палочка";
const PICKAXE_NAME = "§bВолшебная кирка";

const steveTasks = new Map();     // steveId -> task
const steveStuck = new Map();     // steveId -> {x, z, t}
const sneakCooldowns = new Map();
const lastClick = new Map();

// ==================== РЕЙКАСТ ====================
function getTargetBlock(player) {
  try {
    const dim = player.dimension;
    const view = player.getViewDirection();
    const head = typeof player.getHeadLocation === "function"
      ? player.getHeadLocation()
      : { x: player.location.x, y: player.location.y + 1.6, z: player.location.z };

    try {
      if (typeof dim.getBlockFromRay === "function") {
        const hit = dim.getBlockFromRay(head, view, {
          maxDistance: 20,
          includeLiquidBlocks: false,
          includePassableBlocks: false
        });
        if (hit && hit.block) return hit.block;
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
      return b;
    }
  } catch (e) {}
  return null;
}

// ==================== ВЫДАЧА ====================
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

// ==================== СПАВН ПРИ ВХОДЕ ====================
world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;

  system.run(() => {
    player.sendMessage("§a[Стив] Мод загружен!");
    try {
      // Удаляем старых Стивов во всех измерениях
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
      const steve = dim.spawnEntity(STEVE_ID, {
        x: player.location.x + 1,
        y: player.location.y,
        z: player.location.z + 1
      });
      steve.nameTag = "§aСтив-Помощник";

      giveIfMissing(player, "minecraft:stick", WAND_NAME, ["§7ПКМ по блоку — Стив идёт туда"]);
      giveIfMissing(player, "minecraft:diamond_pickaxe", PICKAXE_NAME, ["§7ПКМ по блоку — Стив ломает его"]);
      player.sendMessage("§d[Стив] Ты получил Волшебную палочку и Волшебную кирку!");
    } catch (e) {
      player.sendMessage("§c[Ошибка] " + e.message);
    }
  });
});

// ==================== ОБРАБОТКА КЛИКА ====================
function handleToolUse(player, item, providedBlock = null) {
  if (!item) return false;

  const isWand = item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME;
  const isPick = item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME;
  if (!isWand && !isPick) return false;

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

  const block = providedBlock || getTargetBlock(player);
  if (!block || block.typeId === "minecraft:air") {
    player.sendMessage("§c[Стив] Не вижу блок перед тобой!");
    return true;
  }

  // Точка, куда должен прийти Стив (рядом с блоком / над ним)
  const dest = {
    x: block.x + 0.5,
    y: block.y + 1,
    z: block.z + 0.5
  };

  const task = {
    type: isWand ? "walk" : "break",
    x: dest.x,
    y: dest.y,
    z: dest.z,
    blockPos: { x: block.x, y: block.y, z: block.z },
    phase: "move",
    navStarted: false,
    lastNavTime: 0
  };

  steveTasks.set(steve.id, task);
  steveStuck.delete(steve.id);

  // Запускаем нативную навигацию (плавная ходьба + анимация)
  try {
    steve.navigateTo(dest, { speedMultiplier: 1.2 });
    task.navStarted = true;
    task.lastNavTime = now;
  } catch (e) {}

  if (isWand) {
    player.sendMessage(`§a[Стив] Иду к X=${block.x}, Y=${block.y}, Z=${block.z}`);
  } else {
    player.sendMessage(`§b[Стив] Иду ломать ${block.typeId.replace("minecraft:", "")} (${block.x}, ${block.y}, ${block.z})`);
  }
  return true;
}

world.afterEvents.playerInteractWithBlock.subscribe((e) => {
  try { handleToolUse(e.player, e.itemStack, e.block); } catch (e) {}
});

world.afterEvents.itemUse.subscribe((e) => {
  try { handleToolUse(e.source, e.itemStack, null); } catch (e) {}
});

// ==================== ГЛАВНЫЙ ТИКЕР ====================
system.runInterval(() => {
  try {
    const players = world.getPlayers();
    const now = Date.now();

    // Запасной триггер: присед + инструмент в руке
    for (const p of players) {
      const inv = p.getComponent("inventory");
      if (!inv) continue;
      const item = inv.container.getItem(p.selectedSlotIndex);
      if (!item) continue;

      const isTool =
        (item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME) ||
        (item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME);
      if (!isTool || !p.isSneaking) continue;

      const last = sneakCooldowns.get(p.id) || 0;
      if (now - last > 2000) {
        sneakCooldowns.set(p.id, now);
        handleToolUse(p, item, null);
      }
    }

    const seen = new Set();

    for (const p of players) {
      for (const steve of p.dimension.getEntities({ type: STEVE_ID })) {
        if (seen.has(steve.id)) continue;
        seen.add(steve.id);

        if (!steveTasks.has(steve.id)) continue;
        const task = steveTasks.get(steve.id);

        // ===== ФАЗА ЛОМАНИЯ (1.2 сек с частицами и звуком) =====
        if (task.phase === "breaking") {
          const bp = task.blockPos;
          const block = steve.dimension.getBlock(bp);
          if (!block || block.typeId === "minecraft:air") {
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            continue;
          }

          const dx = task.x - steve.location.x;
          const dz = task.z - steve.location.z;
          if (Math.abs(dx) + Math.abs(dz) > 0.05) {
            try {
              steve.setRotation({ x: 0, y: Math.atan2(-dx, dz) * 180 / Math.PI });
            } catch (e) {}
          }

          const elapsed = now - task.breakStart;

          if (now >= task.nextFx) {
            task.nextFx = now + 200;
            try {
              steve.dimension.spawnParticle("minecraft:basic_crit_particle", {
                x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5
              });
            } catch (e) {}
            try {
              if (players[0]) {
                players[0].playSound("dig.stone", {
                  location: { x: bp.x + 0.5, y: bp.y + 0.5, z: bp.z + 0.5 },
                  volume: 0.6, pitch: 1.0
                });
              }
            } catch (e) {}
          }

          if (elapsed >= 1200) {
            const name = block.typeId.replace("minecraft:", "");
            try {
              if (typeof steve.dimension.runCommand === "function") {
                steve.dimension.runCommand(`setblock ${bp.x} ${bp.y} ${bp.z} minecraft:air destroy`);
              } else {
                block.setType("minecraft:air");
              }
            } catch (e) {
              block.setType("minecraft:air");
            }
            if (players[0]) players[0].sendMessage(`§b[Стив] Сломал блок: ${name}`);
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
          }
          continue;
        }

        // ===== ФАЗА ДВИЖЕНИЯ =====
        const dx = task.x - steve.location.x;
        const dz = task.z - steve.location.z;
        const dy = task.y - steve.location.y;
        const hdist = Math.sqrt(dx * dx + dz * dz);

        // Если ломаем, но блок уже сломали
        if (task.type === "break") {
          const b = steve.dimension.getBlock(task.blockPos);
          if (!b || b.typeId === "minecraft:air") {
            steveTasks.delete(steve.id);
            steveStuck.delete(steve.id);
            continue;
          }
        }

        // Прибытие к цели
        if (task.type === "walk" && hdist < 1.2 && Math.abs(dy) < 2) {
          if (players[0]) players[0].sendMessage("§a[Стив] Пришёл к цели!");
          steveTasks.delete(steve.id);
          steveStuck.delete(steve.id);
          continue;
        }

        // Прибытие к блоку для ломания
        if (task.type === "break" && hdist < 2.2 && Math.abs(dy) < 2.5) {
          try { steve.navigateTo(steve.location); } catch (e) {}
          task.phase = "breaking";
          task.breakStart = now;
          task.nextFx = 0;
          continue;
        }

        // Если навигация вдруг прервалась/не стартовала — перезапускаем раз в 2 сек
        if (now - task.lastNavTime > 2000) {
          try {
            steve.navigateTo({ x: task.x, y: task.y, z: task.z }, { speedMultiplier: 1.2 });
            task.lastNavTime = now;
          } catch (e) {}
        }

        // Подстраховка: если Стив застрял (не двигается 2 сек) — лёгкий импульс + прыжок
        let st = steveStuck.get(steve.id);
        if (!st) { st = { x: steve.location.x, z: steve.location.z, t: now }; steveStuck.set(steve.id, st); }

        if (now - st.t > 2000) {
          const moved = Math.sqrt(
            Math.pow(steve.location.x - st.x, 2) +
            Math.pow(steve.location.z - st.z, 2)
          );
          if (moved < 0.4 && hdist > 2) {
            const h = hdist || 1;
            try {
              steve.applyImpulse({ x: (dx / h) * 0.12, y: 0.28, z: (dz / h) * 0.12 });
            } catch (e) {}
          }
          st.x = steve.location.x;
          st.z = steve.location.z;
          st.t = now;
        }
      }
    }
  } catch (e) {}
}, 2);
