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
        player.sendMessage("§a[Стив] Привет! Бросай мне топор — я подберу.");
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

      // 1. ПОДБОР ТОПОРА (через тип minecraft:item)
      if (!steve.getDynamicProperty("axe_type")) {
        const items = dim.getEntities({
          location: steve.location,
          maxDistance: 7,
          type: "minecraft:item"
        });

        for (const itemEntity of items) {
          let itemComp = null;
          try { itemComp = itemEntity.getComponent("minecraft:item"); } catch (e) {}
          if (!itemComp) continue;

          const type = itemComp.itemStack.typeId;
          if (!AXE_TYPES.includes(type)) continue;

          steve.setDynamicProperty("axe_type", type);
          try {
            steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(type, 1));
          } catch (e) {}
          itemEntity.remove();

          world.setDynamicProperty("steve_axe", type);
          if (players.length > 0) players[0].sendMessage("§a[Стив] Подобрал топор!");
          break;
        }
      }

      // 2. СЛЕДОВАНИЕ ЗА ИГРОКОМ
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

        // Пробуем navigateTo
        let moved = false;
        try {
          steve.navigateTo(nearest.location, { speedMultiplier: 1.2 });
          moved = true;
        } catch (e) {}

        // Если navigateTo не сработал — импульс (усиленный)
        if (!moved) {
          try {
            steve.clearVelocity();
            steve.applyImpulse({ x: (dx / dist) * 0.25, y: 0, z: (dz / dist) * 0.25 });
          } catch (e) {
            if (players.length > 0) players[0].sendMessage("§c[Ошибка движения] " + e.message);
          }
        }
      }

      // 3. ПОВОРОТ К ИГРОКУ (если смотрит > 5 сек)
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
}, 10);
