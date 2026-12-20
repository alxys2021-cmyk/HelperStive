import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен!");

const STEVE_ID = "myaddon:steve_helper";
const WAND_NAME = "§dВолшебная палочка";
const PICKAXE_NAME = "§bВолшебная кирка";

const steveTargets = new Map();   // steveId -> {type:"walk"|"break", x,y,z}
const steveStuck = new Map();     // steveId -> {x,z,t}
const sneakCooldowns = new Map(); // playerId -> lastTime

// ==================== РЕЙКАСТ (шаг 0.5, только твёрдые блоки) ====================
function getTargetBlock(player) {
  try {
    const dim = player.dimension;
    const view = player.getViewDirection();
    const head = player.getHeadLocation
      ? player.getHeadLocation()
      : { x: player.location.x, y: player.location.y + 1.6, z: player.location.z };

    for (let i = 1.5; i <= 20; i += 0.5) {
      const x = Math.floor(head.x + view.x * i);
      const y = Math.floor(head.y + view.y * i);
      const z = Math.floor(head.z + view.z * i);
      const b = dim.getBlock({ x, y, z });
      if (!b) continue;
      if (b.typeId === "minecraft:air") continue;
      if (b.isSolid === false) continue; // трава, факелы, цветы и т.п.

      // Пропускаем блок прямо под ногами игрока
      if (y < player.location.y && Math.floor(player.location.x) === x && Math.floor(player.location.z) === z) continue;

      return b;
    }
  } catch (e) {}
  return null;
}

// ==================== ВЫДАЧА ПРЕДМЕТОВ БЕЗ ДУБЛЕЙ ====================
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
      const dim = player.dimension;

      // Удаляем старых Стивов, чистим карты
      for (const old of dim.getEntities({ type: STEVE_ID })) {
        try { old.remove(); } catch (e) {}
      }
      steveTargets.clear();
      steveStuck.clear();

      const steve = dim.spawnEntity(STEVE_ID, {
        x: player.location.x + 1,
        y: player.location.y,
        z: player.location.z + 1
      });
      steve.nameTag = "§aСтив-Помощник";

      giveIfMissing(player, "minecraft:stick", WAND_NAME, ["§7ПКМ по блоку — Стив идёт туда"]);
      giveIfMissing(player, "minecraft:diamond_pickaxe", PICKAXE_NAME, ["§7ПКМ по блоку — Стив ломает его"]);

      player.sendMessage("§d[Стив] Ты получил Волшебную палочку и Волшебную кирку!");
      player.sendMessage("§7Запасной вариант: держи предмет в руке и приседай, глядя на блок.");
    } catch (e) {
      player.sendMessage("§c[Ошибка] " + e.message);
    }
  });
});

// ==================== ОБРАБОТКА ПАЛОЧКИ / КИРКИ ====================
function handleToolUse(player, item) {
  if (!item) return false;

  const isWand = item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME;
  const isPick = item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME;
  if (!isWand && !isPick) return false;

  const steves = player.dimension.getEntities({
    location: player.location,
    maxDistance: 40,
    type: STEVE_ID
  });
  if (steves.length === 0) {
    player.sendMessage("§c[Стив] Стив не найден рядом!");
    return true;
  }
  const steve = steves[0];

  const block = getTargetBlock(player);
  if (!block) {
    player.sendMessage("§c[Стив] Не вижу блок перед тобой!");
    return true;
  }

  if (isWand) {
    steveTargets.set(steve.id, {
      type: "walk",
      x: block.x + 0.5, y: block.y + 1, z: block.z + 0.5
    });
    player.sendMessage(`§a[Стив] Иду к X=${block.x}, Y=${block.y}, Z=${block.z}`);
  } else {
    steveTargets.set(steve.id, {
      type: "break",
      x: block.x, y: block.y, z: block.z
    });
    player.sendMessage(`§b[Стив] Иду ломать ${block.typeId.replace("minecraft:", "")} (${block.x}, ${block.y}, ${block.z})`);
  }
  return true;
}

// ==================== ТРИГГЕРЫ ====================
world.afterEvents.itemUse.subscribe((eventData) => {
  try { handleToolUse(eventData.source, eventData.itemStack); } catch (e) {}
});

world.afterEvents.playerInteractWithBlock.subscribe((eventData) => {
  try { handleToolUse(eventData.player, eventData.itemStack); } catch (e) {}
});

// ==================== ГЛАВНЫЙ ТИКЕР ====================
system.runInterval(() => {
  try {
    const players = world.getPlayers();
    const now = Date.now();

    // --- Запасной триггер: присед + палочка/кирка в руке ---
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
        handleToolUse(p, item);
      }
    }

    // --- Движение всех Стивов (в их измерениях) ---
    const seen = new Set();
    for (const p of players) {
      for (const steve of p.dimension.getEntities({ type: STEVE_ID })) {
        if (seen.has(steve.id)) continue;
        seen.add(steve.id);

        if (!steveTargets.has(steve.id)) continue;

        const target = steveTargets.get(steve.id);
        const dx = target.x - steve.location.x;
        const dz = target.z - steve.location.z;
        const dy = target.y - steve.location.y;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        // Прибытие
        if (dist < 2.5) {
          if (target.type === "break") {
            const block = steve.dimension.getBlock({ x: target.x, y: target.y, z: target.z });
            if (block && block.typeId !== "minecraft:air") {
              const name = block.typeId.replace("minecraft:", "");
              block.setType("minecraft:air");
              if (players[0]) players[0].sendMessage(`§b[Стив] Сломал блок: ${name}`);
            }
          } else {
            if (players[0]) players[0].sendMessage("§a[Стив] Пришёл к цели!");
          }
          steveTargets.delete(steve.id);
          steveStuck.delete(steve.id);
          continue;
        }

        // Плавное движение: маленький импульс КАЖДЫЙ тик, без clearVelocity
        const h = Math.sqrt(dx * dx + dz * dz) || 1;
        try {
          steve.applyImpulse({ x: (dx / h) * 0.12, y: 0, z: (dz / h) * 0.12 });
        } catch (e) {}

        // Авто-прыжок если застрял (упёрся в ступеньку)
        let st = steveStuck.get(steve.id);
        if (!st) { st = { x: steve.location.x, z: steve.location.z, t: now }; steveStuck.set(steve.id, st); }
        if (now - st.t > 1000) {
          const moved = Math.sqrt(
            Math.pow(steve.location.x - st.x, 2) + Math.pow(steve.location.z - st.z, 2)
          );
          if (moved < 0.5 && dist > 3) {
            try {
              steve.applyImpulse({ x: (dx / h) * 0.15, y: 0.45, z: (dz / h) * 0.15 });
            } catch (e) {}
          }
          st.x = steve.location.x;
          st.z = steve.location.z;
          st.t = now;
        }
      }
    }
  } catch (e) {}
}, 2); // каждые 2 тика — плавнее
