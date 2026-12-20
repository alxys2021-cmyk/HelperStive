import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";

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

// ==================== СОХРАНЕНИЕ / ЗАГРУЗКА ====================
function saveSteve(steve) {
  const axe = steve.getDynamicProperty("axe_type") || "";
  const wood = steve.getDynamicProperty("wood_count") || 0;
  world.setDynamicProperty("steve_axe", axe);
  world.setDynamicProperty("steve_wood", wood);
}

function loadSteve(steve) {
  const axe = world.getDynamicProperty("steve_axe");
  const wood = world.getDynamicProperty("steve_wood");
  if (axe) {
    steve.setDynamicProperty("axe_type", axe);
    try {
      steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(axe, 1));
    } catch (e) {}
  }
  if (wood) steve.setDynamicProperty("wood_count", wood);
}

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
    loadSteve(steve);
    player.sendMessage("§a[Стив] Привет! Возьми §eпалку§a и нажми ПКМ, чтобы открыть меню.");
  }
});

// ==================== МЕНЮ ЧЕРЕЗ ПАЛКУ (itemUse) ====================
world.afterEvents.itemUse.subscribe((eventData) => {
  const player = eventData.source;
  const item = eventData.itemStack;

  if (!item || item.typeId !== "minecraft:stick") return;

  // Ищем Стива рядом с игроком
  const steves = player.dimension.getEntities({
    location: player.location,
    maxDistance: 10,
    type: STEVE_ID
  });
  if (steves.length === 0) return;

  const steve = steves[0];

  const form = new ActionFormData()
    .title("§aСтив-Помощник")
    .body("Чем займёмся?")
    .button("§eИди добудь дерева")
    .button("§cОтмена");

  form.show(player).then((response) => {
    if (response.canceled || response.selection === undefined) return;
    if (response.selection === 0) {
      findAndChopTree(player, steve);
    }
  });
});

// ==================== ПОИСК ДЕРЕВА ====================
function findAndChopTree(player, steve) {
  let bestLog = null;
  let bestDist = 1000;

  for (let dx = -20; dx <= 20; dx++) {
    for (let dy = -5; dy <= 10; dy++) {
      for (let dz = -20; dz <= 20; dz++) {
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

  if (!bestLog) {
    player.sendMessage("§c[Стив] Я не вижу дерева рядом!");
    return;
  }

  steveTargets.set(steve.id, {
    type: "log",
    x: bestLog.x,
    y: bestLog.y,
    z: bestLog.z,
    logType: bestLog.type
  });

  try {
    steve.navigateTo({ x: bestLog.x, y: bestLog.y, z: bestLog.z }, { speedMultiplier: 1.2 });
  } catch (e) {}

  player.sendMessage("§a[Стив] Иду рубить дерево!");
}

// ==================== ПОДБОР ТОПОРА (ТИКЕР) ====================
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  const steves = dim.getEntities({ type: STEVE_ID });

  for (const steve of steves) {
    if (steve.getDynamicProperty("axe_type")) continue;

    const items = dim.getEntities({
      location: steve.location,
      maxDistance: 7,
      type: "minecraft:item"
    });

    for (const itemEntity of items) {
      const comp = itemEntity.getComponent("item");
      if (!comp) continue;
      const type = comp.itemStack.typeId;

      if (AXE_TYPES.includes(type)) {
        steve.setDynamicProperty("axe_type", type);
        try {
          steve.getComponent("equippable").setEquipment("Mainhand", new ItemStack(type, 1));
        } catch (e) {}
        itemEntity.remove();
        saveSteve(steve); // сохраняем сразу

        const players = world.getPlayers();
        if (players.length > 0) players[0].sendMessage(`§a[Стив] Подобрал ${type.replace("minecraft:", "")}!`);
        break;
      }
    }
  }
}, 20);

// ==================== РУБКА ДЕРЕВА (КОГДА ИГРОК ЛОМАЕТ) ====================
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
  } catch (e) {}
});

// ==================== ТИКЕР ЛОМАНИЯ ====================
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
      const block = steve.dimension.getBlock(target);
      if (block && LOG_TYPES.includes(block.typeId)) {
        block.setType("minecraft:air");

        let count = steve.getDynamicProperty("wood_count") || 0;
        count++;
        steve.setDynamicProperty("wood_count", count);
        saveSteve(steve); // сохраняем сразу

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
          saveSteve(steve);
        }
      }
      steveTargets.delete(steveId);
    }
  }
}, 5);
