import { world, system, ItemStack } from "@minecraft/server";

console.warn("§a[Стив] Скрипт загружен!");

const STEVE_ID = "myaddon:steve_helper";
const WAND_NAME = "§dВолшебная палочка";
const PICKAXE_NAME = "§bВолшебная кирка";

const steveTargets = new Map(); // steveId -> { type: "walk"|"break", x, y, z }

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
      } else {
        const steve = dim.spawnEntity(STEVE_ID, {
          x: player.location.x + 1,
          y: player.location.y,
          z: player.location.z + 1
        });
        steve.nameTag = "§aСтив-Помощник";
      }

      // Волшебная палочка (просто идти)
      const wand = new ItemStack("minecraft:stick", 1);
      wand.nameTag = WAND_NAME;
      wand.setLore(["§7Кликни по блоку — Стив пойдёт туда"]);
      player.getComponent("inventory").container.addItem(wand);

      // Волшебная кирка (идти и ломать)
      const pickaxe = new ItemStack("minecraft:diamond_pickaxe", 1);
      pickaxe.nameTag = PICKAXE_NAME;
      pickaxe.setLore(["§7Кликни по блоку — Стив сломает его"]);
      player.getComponent("inventory").container.addItem(pickaxe);

      player.sendMessage("§d[Стив] Ты получил Волшебную палочку и Волшебную кирку!");
    } catch (e) {
      player.sendMessage("§c[Ошибка] " + e.message);
    }
  });
});

// ==================== КЛИК ПАЛОЧКОЙ / КИРКОЙ ПО БЛОКУ ====================
world.afterEvents.playerInteractWithBlock.subscribe((eventData) => {
  const player = eventData.player;
  const item = eventData.itemStack;
  const block = eventData.block;

  if (!item) return;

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

  // Палочка — просто идти
  if (item.typeId === "minecraft:stick" && item.nameTag === WAND_NAME) {
    steveTargets.set(steve.id, {
      type: "walk",
      x: block.x + 0.5,
      y: block.y + 1,
      z: block.z + 0.5
    });
    player.sendMessage(`§a[Стив] Иду к координатам: ${block.x}, ${block.y}, ${block.z}`);
    return;
  }

  // Кирка — идти и ломать
  if (item.typeId === "minecraft:diamond_pickaxe" && item.nameTag === PICKAXE_NAME) {
    steveTargets.set(steve.id, {
      type: "break",
      x: block.x,
      y: block.y,
      z: block.z
    });
    player.sendMessage(`§b[Стив] Иду ломать блок: ${block.x}, ${block.y}, ${block.z}`);
    return;
  }
});

// ==================== ГЛАВНЫЙ ТИКЕР ====================
system.runInterval(() => {
  try {
    const dim = world.getDimension("overworld");
    const steves = dim.getEntities({ type: STEVE_ID });
    const players = world.getPlayers();

    for (const steve of steves) {
      if (!steveTargets.has(steve.id)) continue;

      const target = steveTargets.get(steve.id);
      const dx = target.x - steve.location.x;
      const dy = target.y - steve.location.y;
      const dz = target.z - steve.location.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

      // Дошли до цели
      if (dist < 2) {
        if (target.type === "break") {
          const block = dim.getBlock({ x: target.x, y: target.y, z: target.z });
          if (block) {
            const blockName = block.typeId.replace("minecraft:", "");
            block.setType("minecraft:air");
            if (players.length > 0) players[0].sendMessage(`§b[Стив] Сломал блок: ${blockName}`);
          }
        } else {
          if (players.length > 0) players[0].sendMessage("§a[Стив] Пришёл к цели!");
        }
        steveTargets.delete(steve.id);
        continue;
      }

      // Идём к цели (импульс)
      try {
        steve.clearVelocity();
        steve.applyImpulse({
          x: (dx / dist) * 0.25,
          y: 0,
          z: (dz / dist) * 0.25
        });
      } catch (e) {}
    }
  } catch (e) {}
}, 5);
