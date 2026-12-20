import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен (console.warn)!");

const STEVE_ID = "myaddon:steve_helper";
const WAND_NAME = "§dВолшебная палочка";

const steveTargets = new Map();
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
        player.sendMessage("§a[Стив] Привет! Возьми волшебную палочку и кликни по блоку.");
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

      // Выдаём волшебную палочку
      const wand = new ItemStack("minecraft:stick", 1);
      wand.nameTag = WAND_NAME;
      wand.setLore(["§7Кликни по блоку, чтобы отправить Стива туда!"]);
      player.getComponent("inventory").container.addItem(wand);

    } catch (e) {
      player.sendMessage("§c[Ошибка спавна] " + e.message);
    }
  });
});

// ==================== КЛИК ПАЛОЧКОЙ ПО БЛОКУ ====================
world.afterEvents.playerInteractWithBlock.subscribe((eventData) => {
  const player = eventData.player;
  const item = eventData.itemStack;
  const block = eventData.block;

  if (!item || item.typeId !== "minecraft:stick") return;
  if (item.nameTag !== WAND_NAME) return;

  const steves = player.dimension.getEntities({
    location: player.location,
    maxDistance: 30,
    type: STEVE_ID
  });
  if (steves.length === 0) {
    player.sendMessage("§c[Стив] Стив не найден рядом!");
    return;
  }

  const steve = steves[0];

  steveTargets.set(steve.id, {
    x: block.x + 0.5,
    y: block.y + 1,
    z: block.z + 0.5
  });

  player.sendMessage(`§a[Стив] Иду к координатам: ${block.x}, ${block.y}, ${block.z}`);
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

      // 1. Если есть цель (клик палочкой) — идём к ней
      if (steveTargets.has(steve.id)) {
        const target = steveTargets.get(steve.id);
        const dx = target.x - steve.location.x;
        const dy = target.y - steve.location.y;
        const dz = target.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

        if (dist < 1.5) {
          steveTargets.delete(steve.id);
          nearest.sendMessage("§a[Стив] Пришёл к цели!");
          continue;
        }

        try {
          steve.clearVelocity();
          steve.applyImpulse({ x: (dx / dist) * 0.25, y: 0, z: (dz / dist) * 0.25 });
        } catch (e) {}
        continue;
      }

      // 2. Если цели нет — следуем за игроком (если дальше 5 блоков)
      if (nearestDist > 5) {
        const dx = nearest.location.x - steve.location.x;
        const dy = nearest.location.y - steve.location.y;
        const dz = nearest.location.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        try {
          steve.clearVelocity();
          steve.applyImpulse({ x: (dx / dist) * 0.2, y: 0, z: (dz / dist) * 0.2 });
        } catch (e) {}
      }

      // 3. Поворот к игроку (если смотрит > 5 сек)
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
