import { world, system, ItemStack } from "@minecraft/server";

const STEVE_ID = "myaddon:steve_helper";
const AXE_TYPES = [
  "minecraft:wooden_axe", "minecraft:stone_axe", "minecraft:iron_axe",
  "minecraft:golden_axe", "minecraft:diamond_axe", "minecraft:netherite_axe"
];

// ==================== СПАВН ПРИ ВХОДЕ ====================
world.afterEvents.playerSpawn.subscribe((eventData) => {
  if (!eventData.initialSpawn) return;
  const player = eventData.player;
  const dim = player.dimension;

  const nearby = dim.getEntities({ location: player.location, maxDistance: 40, type: STEVE_ID });
  if (nearby.length === 0) {
    dim.spawnEntity(STEVE_ID, {
      x: player.location.x + 2,
      y: player.location.y,
      z: player.location.z + 2
    });
    player.sendMessage("§a[Стив] Я здесь!");
  }
});

// ==================== ПОДБОР ТОПОРА (ОТЛАДКА) ====================
system.runInterval(() => {
  const dim = world.getDimension("overworld");
  const steves = dim.getEntities({ type: STEVE_ID });
  const players = world.getPlayers();

  for (const steve of steves) {
    // Если уже есть топор — пропускаем
    if (steve.getDynamicProperty("axe_type")) continue;

    const items = dim.getEntities({
      location: steve.location,
      maxDistance: 10,
      type: "minecraft:item"
    });

    // Отладка: пишем, сколько предметов видит Стив (только раз в 5 сек)
    const lastDebug = steve.getDynamicProperty("debug_time") || 0;
    const now = Date.now();
    if (items.length > 0 && now - lastDebug > 5000) {
      steve.setDynamicProperty("debug_time", now);
      if (players.length > 0) {
        players[0].sendMessage(`§7[Дебаг] Стив видит ${items.length} предметов рядом.`);
      }
    }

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

        world.setDynamicProperty("steve_axe", type);
        if (players.length > 0) players[0].sendMessage("§a[Стив] Подобрал топор!");
        break;
      }
    }
  }
}, 20); // раз в секунду
