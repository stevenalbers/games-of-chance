// packages/server/src/games/GameRegistry.ts
import type { GamePlugin, GameType } from "@games-of-chance/shared"

export class GameRegistry {
  private plugins = new Map<GameType, GamePlugin>()

  register(plugin: GamePlugin): void {
    this.plugins.set(plugin.gameType, plugin)
  }

  lookup(gameType: GameType): GamePlugin {
    const plugin = this.plugins.get(gameType)
    if (!plugin) throw new Error(`Unknown gameType: ${gameType}`)
    return plugin
  }

  list(): GameType[] {
    return Array.from(this.plugins.keys())
  }
}

export const registry = new GameRegistry()
