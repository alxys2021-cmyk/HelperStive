import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен (console.warn)!");

const STEVE_ID = "myaddon:steve_helper";
const LOG_TYPES = [
  "minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log",
  "minecraft:jungle_log", "minecraft:acacia_log", "minecraft:dark_oak_log",
  "minecraft:mangrove_log", "minecraft:cherry_log"
];
const AXE_TYPES = [
  "minecraft:wooden_axe", "minecraft:stone_axe", "minecraft:iron_axe",
  "minecraft:golden_axe", "minecraft:diamond_axe", "minecraft:netherite_axe"
];

const steveState = new Map();
const lookTimers = new Map();

// ==================== СПАВН ПРИ ВХОДЕ ====================
world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;

  system.run(() => {
    player.sendMessage("§a[Стив] Мод загружен!");

    try {
      const dim = player.dimension;
      const allSteves = dim.getEntities({ type: STEVE_ID });

      if (allSteves.length > 0) {
        allSteves[0].teleport({
          x: player.location.x + 1,
          y: player.location.y,
          z: player.location.z + 1
        });
        player.sendMessage("§a[Стив] Я здесь!");
      } else {
        const steve = dim.spawnEntity(STEVE_ID, {
          x: player.location.x + 1,
          y: player.location.y,
          z: player.location.z + 1
        });
        steve.nameTag = "§aСтив-Помощник";
        player.sendMessage("§a[Стив] Привет! Дай мне топор — буду рубить быстрее.");
      }

      system.runTimeout(() => {
        try {
          const steves = dim.getEntities({ type: STEVE_ID });
          if (steves.length > 0) {
            steves[0].teleport({
              x: player.location.x + 1,
              y: player.location.y,
              z: player.location.z + 1
            });
          }
        } catch (e) {}
      }, 20);

    } catch (e) {
      player.sendMessage("§c[Ошибка спавна] " + e.message);
    }
  });
});

// ==================== ПЕРЕДАЧА ТОПОРА ====================
world.afterEvents.itemUse.subscribe((eventData) => {
  const player = eventData.source;
  const item = eventData.itemStack;

  if (!item || !AXE_TYPES.includes(item.typeId)) return;

  const steves = player.dimension.getEntities({
    location: player.location,
    maxDistance: 7,
    type: STEVE_ID
  });

  if (steves.length === 0) return;

  const steve = steves[0];

  const oldAxe = steve.getDynamicProperty("axe_type");
  if (oldAxe && oldAxe !== item.typeId) {
    try {
      player.getComponent("inventory").container.addItem(new ItemStack(oldAxe, 1));
      player.sendMessage(`§a[Стив] Возвращаю старый топор (${oldAxe.replace("minecraft:", "")})!`);
    } catch (e) {
      player.dimension.spawnItem(new ItemStack(oldAxe, 1), player.location);
    }
  }

  const inv = player.getComponent("inventory").container;
  const slot = player.selectedSlotIndex;
  const cur = inv.getItem(slot);
  if (cur) {
    if (cur.amount > 1) { cur.amount -= 1; inv.setItem(slot, cur); }
    else inv.setItem(slot, undefined);
  }

  steve.setDynamicProperty("axe_type", item.typeId);
  try {
    steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(item.typeId, 1));
  } catch (e) {}
  world.setDynamicProperty("steve_axe", item.typeId);

  player.sendMessage("§a[Стив] Спасибо! Теперь буду рубить быстрее.");
});

// ==================== ГЛАВНЫЙ ТИКЕР ====================
system.runInterval(() => {
  try {
    const dim = world.getDimension("overworld");
    const steves = dim.getEntities({ type: STEVE_ID });
    const players = world.getPlayers();

    for (const steve of steves) {
      if (players.length === 0) continue;

      let nearest = players[0];
      let nearestDist = 1000;
      for (const p of players) {
        const d = Math.sqrt(
          Math.pow(p.location.x - steve.location.x, 2) +
          Math.pow(p.location.y - steve.location.y, 2) +
          Math.pow(p.location.z - steve.location.z, 2)
        );
        if (d < nearestDist) { nearestDist = d; nearest = p; }
      }

      let state = steveState.get(steve.id);
      if (!state) {
        state = { mode: "idle", target: null, woodCount: 0, restUntil: 0, logType: null, lastChop: 0 };
        steveState.set(steve.id, state);
      }

      const now = Date.now();
      const hasAxe = !!steve.getDynamicProperty("axe_type");

      // === РЕЖИМ ПОКОЯ ===
      if (state.mode === "rest") {
        if (now >= state.restUntil) state.mode = "idle";
        continue;
      }

      // === РЕЖИМ ВОЗВРАТА ===
      if (state.mode === "return") {
        if (nearestDist < 3) {
          const woodCount = state.woodCount || 0;
          if (woodCount > 0) {
            const item = new ItemStack(state.logType || "minecraft:oak_log", woodCount);
            try {
              nearest.getComponent("inventory").container.addItem(item);
              nearest.sendMessage(`§a[Стив] Собрал ${woodCount} брёвен! Держи!`);
            } catch (e) {
              nearest.dimension.spawnItem(item, nearest.location);
            }
          }
          state.woodCount = 0;
          state.mode = "rest";
          state.restUntil = now + 30000;
          nearest.sendMessage("§a[Стив] Передышка 30 секунд.");
          continue;
        }

        if (nearestDist <= 10) {
          try {
            steve.teleport({
              x: nearest.location.x + 1,
              y: nearest.location.y,
              z: nearest.location.z + 1
            });
          } catch (e) {}
          continue;
        }

        const dx = nearest.location.x - steve.location.x;
        const dy = nearest.location.y - steve.location.y;
        const dz = nearest.location.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        try {
          steve.applyImpulse({ x: (dx / dist) * 0.25, y: 0, z: (dz / dist) * 0.25 });
        } catch (e) {}
        continue;
      }

      // === РЕЖИМ РУБКИ ===
      if (state.mode === "chop") {
        if (!state.target) {
          state.mode = "idle";
          continue;
        }

        const dx = state.target.x - steve.location.x;
        const dy = state.target.y - steve.location.y;
        const dz = state.target.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

        if (dist < 2.5) {
          const chopDelay = hasAxe ? 500 : 3000;
          if (now - state.lastChop < chopDelay) continue;
          state.lastChop = now;

          const block = steve.dimension.getBlock(state.target);
          if (block && LOG_TYPES.includes(block.typeId)) {
            block.setType("minecraft:air");

            let count = steve.getDynamicProperty("wood_count") || 0;
            count++;
            steve.setDynamicProperty("wood_count", count);
            state.woodCount = count;
            state.logType = block.typeId;

            let nextLog = null;
            for (let dy2 = -1; dy2 <= 6; dy2++) {
              const bx = state.target.x;
              const by = state.target.y + dy2;
              const bz = state.target.z;
              const b = steve.dimension.getBlock({ x: bx, y: by, z: bz });
              if (b && LOG_TYPES.includes(b.typeId) && !(bx === state.target.x && by === state.target.y && bz === state.target.z)) {
                nextLog = { x: bx, y: by, z: bz };
                break;
              }
            }

            if (nextLog) {
              state.target = nextLog;
              steve.applyImpulse({
                x: (nextLog.x - steve.location.x) / 2 * 0.3,
                y: 0,
                z: (nextLog.z - steve.location.z) / 2 * 0.3
              });
            } else {
              state.mode = "return";
              nearest.sendMessage("§a[Стив] Дерево срублено! Иду к тебе.");
            }
          } else {
            state.mode = "idle";
          }
        } else {
          try {
            steve.applyImpulse({ x: (dx / dist) * 0.25, y: 0, z: (dz / dist) * 0.25 });
          } catch (e) {}
        }
        continue;
      }

      // === РЕЖИМ ОЖИДАНИЯ ===
      let bestLog = null;
      let bestDist = 1000;
      for (let dx = -20; dx <= 20; dx++) {
        for (let dy = -5; dy <= 10; dy++) {
          for (let dz = -20; dz <= 20; dz++) {
            const bx = Math.floor(nearest.location.x) + dx;
            const by = Math.floor(nearest.location.y) + dy;
            const bz = Math.floor(nearest.location.z) + dz;
            const b = nearest.dimension.getBlock({ x: bx, y: by, z: bz });
            if (b && LOG_TYPES.includes(b.typeId)) {
              const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (dist < bestDist) {
                bestDist = dist;
                bestLog = { x: bx, y: by, z: bz, type: b.typeId };
              }
            }
          }
        }
      }

      if (bestLog) {
        state.mode = "chop";
        state.target = bestLog;
        nearest.sendMessage("§a[Стив] Вижу дерево! Иду рубить.");
        continue;
      }

      if (nearestDist > 5) {
        const dx = nearest.location.x - steve.location.x;
        const dy = nearest.location.y - steve.location.y;
        const dz = nearest.location.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        try {
          steve.applyImpulse({ x: (dx / dist) * 0.25, y: 0, z: (dz / dist) * 0.25 });
        } catch (e) {}
      }

      for (const p of players) {
        const toSteve = {
          x: steve.location.x - p.location.x,
          y: steve.location.y - p.location.y,
          z: steve.location.z - p.location.z
        };
        const distToSteve = Math.sqrt(toSteve.x**2 + toSteve.y**2 + toSteve.z**2);
        if (distToSteve > 30) continue;

        const view = p.getViewDirection();
        const dot = (toSteve.x * view.x + toSteve.y * view.y + toSteve.z * view.z) / (distToSteve || 1);

        if (dot > 0.9) {
          const nowLook = Date.now();
          if (!lookTimers.has(p.id)) {
            lookTimers.set(p.id, nowLook);
          } else {
            const elapsed = nowLook - lookTimers.get(p.id);
            if (elapsed >= 5000) {
              const dx = p.location.x - steve.location.x;
              const dz = p.location.z - steve.location.z;
              const yaw = Math.atan2(-dx, dz) * (180 / Math.PI);
              try {
                steve.teleport(steve.location, { rotation: { x: 0, y: yaw } });
              } catch (e) {}
              lookTimers.delete(p.id);
            }
          }
        } else {
          lookTimers.delete(p.id);
        }
      }
    }
  } catch (e) {}
}, 5);
