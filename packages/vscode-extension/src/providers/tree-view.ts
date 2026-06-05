import * as vscode from "vscode";
import { runCommand } from "../services/forge-cli";

/**
 * Categories displayed in the Forge explorer tree view.
 */
export type TreeCategory = "models" | "secrets" | "deployments";

/**
 * Tree item data for the Forge explorer.
 */
class ForgeTreeItem extends vscode.TreeItem {
  constructor(
    label: string,
    description: string,
    icon: vscode.ThemeIcon,
    collapsibleState: vscode.TreeItemCollapsibleState,
    command?: vscode.Command,
  ) {
    super(label, collapsibleState);
    this.description = description;
    this.iconPath = icon;
    this.command = command;
    this.contextValue = "forgeTreeItem";
  }
}

/**
 * Tree data provider for the Forge explorer sidebar.
 *
 * Shows three root nodes — Models, Secrets, Deployments — each
 * populated by running the corresponding forge CLI command.
 */
export class ForgeTreeDataProvider
  implements vscode.TreeDataProvider<ForgeTreeItem>
{
  private _onDidChangeTreeData = new vscode.EventEmitter<
    ForgeTreeItem | undefined
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private readonly category: TreeCategory;
  private items: string[] = [];

  constructor(category: TreeCategory) {
    this.category = category;
  }

  /**
   * Refresh the tree view by re-running the CLI command.
   */
  refresh(): void {
    this.loadItems().catch(() => {
      this.items = [];
    });
    this._onDidChangeTreeData.fire(undefined);
  }

  /**
   * Load items from the forge CLI based on the category.
   */
  private async loadItems(): Promise<void> {
    try {
      switch (this.category) {
        case "models": {
          const output = await runCommand(["models", "list"]);
          this.items = output
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => l.length > 0);
          break;
        }
        case "secrets": {
          const output = await runCommand(["secrets", "list"]);
          this.items = output
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => l.length > 0);
          break;
        }
        case "deployments": {
          const output = await runCommand(["status"]);
          this.items = output
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => l.length > 0);
          break;
        }
      }
    } catch {
      this.items = ["⚠ CLI unavailable or not configured"];
    }
  }

  /**
   * Return the root tree item for a given element.
   */
  getTreeItem(element: ForgeTreeItem): vscode.TreeItem {
    return element;
  }

  /**
   * Return the children of a given tree item.
   */
  async getChildren(element?: ForgeTreeItem): Promise<ForgeTreeItem[]> {
    if (!element) {
      // Return the single root node for this category
      return this.getRootItem();
    }
    // Leaf nodes have no children
    return [];
  }

  /**
   * Build the root tree item for this category, populated with
   * items loaded from the CLI.
   */
  private getRootItem(): ForgeTreeItem[] {
    const iconMap: Record<TreeCategory, vscode.ThemeIcon> = {
      models: new vscode.ThemeIcon("symbol-misc"),
      secrets: new vscode.ThemeIcon("lock"),
      deployments: new vscode.ThemeIcon("cloud-upload"),
    };

    const labelMap: Record<TreeCategory, string> = {
      models: "Models",
      secrets: "Secrets",
      deployments: "Deployments",
    };

    const item = new ForgeTreeItem(
      labelMap[this.category],
      `${this.items.length} item(s)`,
      iconMap[this.category],
      vscode.TreeItemCollapsibleState.Expanded,
    );

    // Add child items as description
    if (this.items.length > 0) {
      item.description = this.items.join(", ");
    }

    return [item];
  }
}
