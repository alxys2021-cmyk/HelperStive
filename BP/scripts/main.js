import { world, system } from "@minecraft/server";

const STEVE_ID = "myaddon:steve_helper";

world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;
  player.sendMessage("§a[ТЕСТ] Скрипт загружен! Спавню Стива...");

  const dim = player.dimension;
  const nearby = dim.getEntities({ location: player.location, maxDistance: 40, type: STEVE_ID });
  if (nearby.length > 0) {
    player.sendMessage("§e[ТЕСТ] Стив уже рядом.");
    return;
  }

  try {
    const steve = dim.spawnEntity(STEVE_ID, {
      x: player.location.x + 2,
      y: player.location.y,
      z: player.location.z + 2
    });
    player.sendMessage("§a[ТЕСТ] Стив успешно заспавнен!");
  } catch (e) {
    player.sendMessage("§c[ОШИБКА] Не удалось заспавнить Стива: " + e.message);
  }
});
