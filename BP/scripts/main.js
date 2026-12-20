import { world, system, ItemStack } from "@minecraft/server";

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

const steveTargets = new Map();

// ==================== СПАВН ПРИ ВХОДЕ ====================
world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;
  const dim = player.dimension;

  const nearby = dim.getEntities({
    location: player.location,
    maxDistance: 40,
    type: STEVE_ID
  });

  if (nearby.length === 0) {
    const steve = dim.spawnEntity(STEVE_ID, {
      x: player.location.x + 2,
      y: player.location.y,
      z: player.location.z + 2
    });
    steve.nameTag = "§aСтив-Помощник";
    player.sendMessage("§a[Стив] Привет! Бросай мне топор — я подберу.");
  }
});

// ==================== ПОДБОР ТОПОРА (ЧЕРЕЗ ВСЕ СУЩНОСТИ) ====================
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  const steves = dim.getEntities({ type: STEVE_ID });
  const players = world.getPlayers();

  for (const steve of steves) {
    if (steve.getDynamicProperty("axe_type")) continue;

    // Получаем ВСЕ сущности в радиусе 10 блоков
    const entities = dim.getEntities({
      location: steve.location,
      maxDistance: 10
    });

    for (const entity of entities) {
      // Пропускаем самого Стива и игроков
      if (entity.id === steve.id) continue;
      if (entity.typeId === "minecraft:player") continue;

      // Проверяем, есть ли компонент item
      let itemComp = null;
      try {
        itemComp = entity.getComponent("minecraft:item");
      } catch (e) {}
      if (!itemComp) {
        try {
          itemComp = entity.getComponent("item");
        } catch (e) {}
      }

      if (!itemComp) continue;

      const type = itemComp.itemStack.typeId;
      if (!AXE_TYPES.includes(type)) continue;

      // Подбираем топор
      steve.setDynamicProperty("axe_type", type);
      try {
        steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(type, 1));
      } catch (e) {}
      entity.remove();

      world.setDynamicProperty("steve_axe", type);
      if (players.length > 0) players[0].sendMessage("§a[Стив] Подобрал топор!");
      break;
    }
  }
}, 20);

// ==================== СЛЕДОВАНИЕ ЗА ИГРОКОМ + ЛОМАНИЕ ====================
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  const steves = dim.getEntities({ type: STEVE_ID });
  const players = world.getPlayers();

  for (const steve of steves) {
    if (players.length === 0) continue;

    // Если есть цель — идём к ней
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
          world.setDynamicProperty("steve_wood", count);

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
            world.setDynamicProperty("steve_wood", 0);
          }
        }
        steveTargets.delete(steve.id);
      } else {
        const impulse = 0.15;
        steve.applyImpulse({ x: (dx / dist) * impulse, y: 0, z: (dz / dist) * impulse });
      }
      continue;
    }

    // Иначе следуем за игроком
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
      steve.applyImpulse({ x: (dx / dist) * impulse, y: 0, z: (dz / dist) * impulse });
    }
  }
}, 10);

// ==================== КОГДА ИГРОК ЛОМАЕТ БРЕВНО ====================
world.afterEvents.playerBreakBlock.subscribe((eventData) => {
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
});
