/**
 * Model listing route handlers.
 *
 * Provides endpoints for listing available models and retrieving
 * information about a specific model. Model data comes from the
 * model registry configuration.
 *
 * @module routes/models
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import type { ModelEntry, Environment } from "@forge/shared";
import type { ModelRegistryService } from "../services/model-registry.js";

/**
 * Handle GET /v1/models — list all available models.
 *
 * Returns an array of model objects in a format compatible with
 * the OpenAI /v1/models endpoint.
 *
 * @param req - The incoming HTTP request.
 * @param res - The server response.
 * @param registry - The model registry service.
 * @param env - The current deployment environment.
 */
export function handleListModels(
  _req: IncomingMessage,
  res: ServerResponse,
  registry: ModelRegistryService,
  env: Environment,
): void {
  const models = registry.listModels(env);

  const response = {
    object: "list",
    data: models.map((model: ModelEntry) => ({
      id: model.name,
      object: "model",
      created: Math.floor(Date.now() / 1000),
      owned_by: model.provider,
      enabled: registry.isModelEnabled(model.name, env),
      model_id: model.modelId ?? model.name,
    })),
  };

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify(response));
}

/**
 * Handle GET /v1/models/:model — get a single model's details.
 *
 * Returns model information in OpenAI-compatible format, or 404 if
 * the model is not found in the registry.
 *
 * @param req - The incoming HTTP request.
 * @param res - The server response.
 * @param registry - The model registry service.
 * @param env - The current deployment environment.
 * @param modelName - The model name from the URL path.
 */
export function handleGetModel(
  _req: IncomingMessage,
  res: ServerResponse,
  registry: ModelRegistryService,
  env: Environment,
  modelName: string,
): void {
  const model = registry.getModel(modelName, env);

  if (!model) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: {
          type: "not_found",
          code: "model_not_found",
          message: `Model '${modelName}' not found`,
        },
      }),
    );
    return;
  }

  const response = {
    id: model.name,
    object: "model",
    created: model.approvedAt
      ? Math.floor(new Date(model.approvedAt).getTime() / 1000)
      : Math.floor(Date.now() / 1000),
    owned_by: model.provider,
    enabled: registry.isModelEnabled(model.name, env),
    model_id: model.modelId ?? model.name,
    permissions: {
      can_chat: true,
      can_embed: model.provider !== "anthropic",
    },
  };

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify(response));
}
