import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен (console.warn)!");

const STEVE_ID = "myaddon:steve_helper";
const LOG_TYPES = [
  "minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log",
  "minecraft:jungle_log", "minecraft:acacia_log", "minecraft:dark_oak_log",
  "minecraft:mangrove_log", "minecraft:cherry_log"
];

const steveTargets = new Map();
const lookTimers = new Map(); // playerId -> startTime (когда начал смотреть)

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
        player.sendMessage("§a[Стив] Привет! Ломай дерево — я помогу рубить.");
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

// ==================== ГЛАВНЫЙ ТИКЕР ====================
system.runInterval(() => {
  try {
    const dim = world.getDimension("overworld");
    const steves = dim.getEntities({ type: STEVE_ID });
    const players = world.getPlayers();

    for (const steve of steves) {
      if (players.length === 0) continue;

      // 1. Если есть цель — идём к ней
      if (steveTargets.has(steve.id)) {
        const target = steveTargets.get(steve.id);
        const dx = target.x - steve.location.x;
        const dy = target.y - steve.location.y;
        const dz = target.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

        if (dist < 2.5) {
          const block = steve.dimension.getBlock(target);
          if (block && LOG_TYPES.includes(block.typeId)) {
            block.setType("minecraft:air");

            let count = steve.getDynamicProperty("wood_count") || 0;
            count++;
            steve.setDynamicProperty("wood_count", count);

            if (players.length > 0) players[0].sendMessage(`§a[Стив] Срубил бревно! (${count}/10)`);

            if (count >= 10 && players.length > 0) {
              const owner = players[0];
              const item = new ItemStack(target.logType, 10);
              try {
                owner.getComponent("inventory").container.addItem(item);
                owner.sendMessage("§a[Стив] Собрал 10 брёвен! Держи!");
              } catch (e) {
                owner.dimension.spawnItem(item, owner.location);
              }
              steve.setDynamicProperty("wood_count", 0);
            }
          }
          steveTargets.delete(steve.id);
        } else {
          const impulse = 0.15;
          try {
            steve.applyImpulse({ x: (dx / dist) * impulse, y: 0, z: (dz / dist) * impulse });
          } catch (e) {}
        }
        continue;
      }

      // 2. Следование за игроком (если дальше 5 блоков)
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

      if (nearestDist > 5) {
        const dx = nearest.location.x - steve.location.x;
        const dy = nearest.location.y - steve.location.y;
        const dz = nearest.location.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        const impulse = 0.12;
        try {
          steve.applyImpulse({ x: (dx / dist) * impulse, y: 0, z: (dz / dist) * impulse });
        } catch (e) {}
      }

      // 3. Поворот к игроку, если он смотрит на Стива > 5 сек
      for (const p of players) {
        const toSteve = {
          x: steve.location.x - p.location.x,
          y: steve.location.y - p.location.y,
          z: steve.location.z - p.location.z
        };
        const distToSteve = Math.sqrt(toSteve.x**2 + toSteve.y**2 + toSteve.z**2);
        if (distToSteve > 30) continue;

        // Вектор взгляда игрока
        const view = p.getViewDirection();
        const dot = (toSteve.x * view.x + toSteve.y * view.y + toSteve.z * view.z) / (distToSteve || 1);

        // Если игрок смотрит примерно на Стива (dot > 0.9 — угол < 25°)
        if (dot > 0.9) {
          const now = Date.now();
          if (!lookTimers.has(p.id)) {
            lookTimers.set(p.id, now);
          } else {
            const elapsed = now - lookTimers.get(p.id);
            if (elapsed >= 5000) {
              // Стив поворачивается к игроку (телепорт с поворотом)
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
}, 10);

// ==================== КОГДА ИГРОК ЛОМАЕТ БРЕВНО ====================
world.afterEvents.playerBreakBlock.subscribe((eventData) => {
  try {
    const player = eventData.player;
    const block = eventData.block;

    if (!LOG_TYPES.includes(block.typeId)) return;

    const steves = player.dimension.getEntities({
      location: player.location,
      maxDistance: 30,
      type: STEVE_ID
    });
    if (steves.length === 0) return;

    const steve = steves[0];

    let bestLog = null;
    let bestDist = 1000;
    for (let dx = -12; dx <= 12; dx++) {
      for (let dy = -3; dy <= 6; dy++) {
        for (let dz = -12; dz <= 12; dz++) {
          const bx = Math.floor(steve.location.x) + dx;
          const by = Math.floor(steve.location.y) + dy;
          const bz = Math.floor(steve.location.z) + dz;
          const b = player.dimension.getBlock({ x: bx, y: by, z: bz });
          if (b && LOG_TYPES.includes(b.typeId)) {
            if (bx === block.x && by === block.y && bz === block.z) continue;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist < bestDist) {
              bestDist = dist;
              bestLog = { x: bx, y: by, z: bz, type: b.typeId };
            }
          }
        }
      }
    }

    if (!bestLog) return;

    steveTargets.set(steve.id, {
      type: "log",
      x: bestLog.x,
      y: bestLog.y,
      z: bestLog.z,
      logType: bestLog.type
    });
  } catch (e) {}
});
