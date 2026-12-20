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

const steveTargets = new Map(); // steveId -> target {x,y,z,type}

// ==================== СПАВН ПРИ ВХОДЕ ====================
world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;

  const nearby = player.dimension.getEntities({
    location: player.location,
    maxDistance: 40,
    type: STEVE_ID
  });

  if (nearby.length === 0) {
    const steve = player.dimension.spawnEntity(STEVE_ID, {
      x: player.location.x + 2,
      y: player.location.y,
      z: player.location.z + 2
    });
    steve.nameTag = "§aСтив-Помощник";
    player.sendMessage("§a[Стив] Привет! Бросай мне топор — я буду рубить дерево.");
  }
});

// ==================== ПОДБОР ТОПОРА ====================
world.afterEvents.itemDropped.subscribe((eventData) => {
  const item = eventData.itemStack;
  const source = eventData.source;
  if (!source) return;
  if (!AXE_TYPES.includes(item.typeId)) return;

  const steves = source.dimension.getEntities({
    location: source.location,
    maxDistance: 10,
    type: STEVE_ID
  });
  if (steves.length === 0) return;

  const steve = steves[0];

  // Удаляем выпавший предмет с земли
  const droppedItems = source.dimension.getEntities({
    location: source.location,
    maxDistance: 5,
    type: "minecraft:item"
  });
  for (const e of droppedItems) {
    const comp = e.getComponent("item");
    if (comp && comp.itemStack.typeId === item.typeId) {
      e.remove();
      break;
    }
  }

  // Сохраняем топор и показываем в руке
  steve.setDynamicProperty("axe_type", item.typeId);
  try {
    steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(item.typeId, 1));
  } catch (e) {}
  source.sendMessage(`§a[Стив] Я подобрал ${item.typeId.replace("minecraft:", "")}!`);
});

// ==================== РУБКА ДЕРЕВА (ЗАПУСК ЦЕЛИ) ====================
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

  // Ищем ближайшее бревно
  let bestLog = null;
  let bestDist = 1000;
  for (let dx = -10; dx <= 10; dx++) {
    for (let dy = -3; dy <= 6; dy++) {
      for (let dz = -10; dz <= 10; dz++) {
        const bx = Math.floor(steve.location.x) + dx;
        const by = Math.floor(steve.location.y) + dy;
        const bz = Math.floor(steve.location.z) + dz;
        const b = player.dimension.getBlock({ x: bx, y: by, z: bz });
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

  if (!bestLog) return;

  // Запоминаем цель
  steveTargets.set(steve.id, bestLog);

  // Команда идти к дереву (навигация)
  try {
    steve.navigateTo({ x: bestLog.x, y: bestLog.y, z: bestLog.z }, { speedMultiplier: 1.2 });
  } catch (e) {
    // fallback: импульс
    const dx = bestLog.x - steve.location.x;
    const dy = bestLog.y - steve.location.y;
    const dz = bestLog.z - steve.location.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    steve.applyImpulse({ x: (dx / len) * 0.5, y: 0.1, z: (dz / len) * 0.5 });
  }
});

// ==================== ТИКЕР: СТИВ ЛОМАЕТ, КОГДА ДОБЕЖАЛ ====================
system.runInterval(() => {
  for (const [steveId, target] of steveTargets.entries()) {
    const steve = world.getEntity(steveId);
    if (!steve) {
      steveTargets.delete(steveId);
      continue;
    }

    const dx = target.x - steve.location.x;
    const dy = target.y - steve.location.y;
    const dz = target.z - steve.location.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist < 2.5) {
      // Стив добежал — ломаем бревно
      const block = steve.dimension.getBlock(target);
      if (block && LOG_TYPES.includes(block.typeId)) {
        block.setType("minecraft:air");

        let count = steve.getDynamicProperty("wood_count") || 0;
        count++;
        steve.setDynamicProperty("wood_count", count);

        // Ближайший игрок как владелец
        const players = world.getPlayers();
        let owner = players[0];
        let ownerDist = 1000;
        for (const p of players) {
          const pd = Math.sqrt(
            Math.pow(p.location.x - steve.location.x, 2) +
            Math.pow(p.location.y - steve.location.y, 2) +
            Math.pow(p.location.z - steve.location.z, 2)
          );
          if (pd < ownerDist) { ownerDist = pd; owner = p; }
        }

        if (owner) owner.sendMessage(`§a[Стив] Срубил бревно! (${count}/10)`);

        if (count >= 10 && owner) {
          const item = new ItemStack(target.type, 10);
          try {
            owner.getComponent("inventory").container.addItem(item);
            owner.sendMessage("§a[Стив] Собрал 10 брёвен! Держи!");
          } catch (e) {
            owner.dimension.spawnItem(item, owner.location);
          }
          steve.setDynamicProperty("wood_count", 0);
        }
      }
      steveTargets.delete(steveId);
    } else {
      // Если ещё не дошёл — двигаем импульсами
      const impulse = 0.1;
      steve.applyImpulse({
        x: (dx / dist) * impulse,
        y: 0,
        z: (dz / dist) * impulse
      });
    }
  }
}, 5);
