import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен (console.warn)!");

const STEVE_ID = "myaddon:steve_helper";
const AXE_TYPES = [
  "minecraft:wooden_axe", "minecraft:stone_axe", "minecraft:iron_axe",
  "minecraft:golden_axe", "minecraft:diamond_axe", "minecraft:netherite_axe"
];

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
        player.sendMessage("§a[Стив] Привет! Дай мне топор в руку (ПКМ рядом со мной).");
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

// ==================== ПЕРЕДАЧА ТОПОРА (ПКМ ТОПОРОМ РЯДОМ СО СТИВОМ) ====================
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

  player.sendMessage("§a[Стив] Спасибо! Теперь у меня есть топор.");
});

// ==================== ГЛАВНЫЙ ТИКЕР (ДВИЖЕНИЕ + ПОВОРОТ) ====================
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

      // ДВИЖЕНИЕ: если дальше 5 блоков — даём импульс каждые 5 тиков
      if (nearestDist > 5) {
        const dx = nearest.location.x - steve.location.x;
        const dy = nearest.location.y - steve.location.y;
        const dz = nearest.location.z - steve.location.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

        // Импульс в сторону игрока (постоянно подталкивает)
        try {
          steve.applyImpulse({
            x: (dx / dist) * 0.25,
            y: 0,
            z: (dz / dist) * 0.25
          });
        } catch (e) {}
      }

      // ПОВОРОТ К ИГРОКУ (только если смотрит > 5 сек)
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
          const now = Date.now();
          if (!lookTimers.has(p.id)) {
            lookTimers.set(p.id, now);
          } else {
            const elapsed = now - lookTimers.get(p.id);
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
}, 5); // каждые 5 тиков (0.25 сек) — импульс не затухает
