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

// ==================== СОХРАНЕНИЕ ПРОГРЕССА ====================
function saveSteveProgress(steve) {
  const axe = steve.getDynamicProperty("axe_type") || "";
  const wood = steve.getDynamicProperty("wood_count") || 0;
  world.setDynamicProperty("steve_saved_axe", axe);
  world.setDynamicProperty("steve_saved_wood", wood);
}

function loadSteveProgress(steve) {
  const axe = world.getDynamicProperty("steve_saved_axe");
  const wood = world.getDynamicProperty("steve_saved_wood");
  
  if (axe) {
    steve.setDynamicProperty("axe_type", axe);
    try {
      steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(axe, 1));
    } catch (e) {}
  }
  if (wood) {
    steve.setDynamicProperty("wood_count", wood);
  }
}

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
    loadSteveProgress(steve);
    player.sendMessage("§a[Стив] Привет! Бросай мне топор — я буду рубить дерево.");
  }
});

// ==================== УДАЛЕНИЕ ПРИ ВЫХОДЕ (С СОХРАНЕНИЕМ) ====================
world.afterEvents.playerLeave.subscribe((eventData) => {
  const overworld = world.getDimension("overworld");
  const steves = overworld.getEntities({ type: STEVE_ID });
  for (const steve of steves) {
    saveSteveProgress(steve);
    steve.remove();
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
    maxDistance: 7,
    type: STEVE_ID
  });
  if (steves.length === 0) return;

  const steve = steves[0];

  const droppedItems = source.dimension.getEntities({
    location: source.location,
    maxDistance: 7,
    type: "minecraft:item"
  });
  let targetItem = null;
  for (const e of droppedItems) {
    const comp = e.getComponent("item");
    if (comp && comp.itemStack.typeId === item.typeId) {
      targetItem = e;
      break;
    }
  }

  if (targetItem) {
    steveTargets.set(steve.id, {
      type: "axe",
      x: targetItem.location.x,
      y: targetItem.location.y,
      z: targetItem.location.z,
      entityId: targetItem.id
    });
    source.sendMessage("§a[Стив] Вижу топор! Иду подбирать...");
  }
});

// ==================== РУБКА ДЕРЕВА ====================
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

  try {
    steve.navigateTo({ x: bestLog.x, y: bestLog.y, z: bestLog.z }, { speedMultiplier: 1.2 });
  } catch (e) {
    const dx = bestLog.x - steve.location.x;
    const dy = bestLog.y - steve.location.y;
    const dz = bestLog.z - steve.location.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    steve.applyImpulse({ x: (dx / len) * 0.5, y: 0.1, z: (dz / len) * 0.5 });
  }
});

// ==================== ТИКЕР ====================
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

    if (target.type === "axe") {
      const entity = world.getEntity(target.entityId);
      if (!entity) {
        steveTargets.delete(steveId);
        continue;
      }

      if (dist < 2) {
        const comp = entity.getComponent("item");
        if (comp) {
          const axeType = comp.itemStack.typeId;
          steve.setDynamicProperty("axe_type", axeType);
          try {
            steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(axeType, 1));
          } catch (e) {}
          entity.remove();
          steveTargets.delete(steveId);
          const players = world.getPlayers();
          if (players.length > 0) players[0].sendMessage("§a[Стив] Подобрал топор! Теперь буду рубить им.");
        }
      } else {
        const impulse = 0.1;
        steve.applyImpulse({ x: (dx / dist) * impulse, y: 0, z: (dz / dist) * impulse });
      }
      continue;
    }

    if (dist < 2.5) {
      const block = steve.dimension.getBlock(target);
      if (block && LOG_TYPES.includes(block.typeId)) {
        block.setType("minecraft:air");

        let count = steve.getDynamicProperty("wood_count") || 0;
        count++;
        steve.setDynamicProperty("wood_count", count);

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
      steveTargets.delete(steveId);
    } else {
      const impulse = 0.1;
      steve.applyImpulse({ x: (dx / dist) * impulse, y: 0, z: (dz / dist) * impulse });
    }
  }
}, 5);
