import { JsonRpcConnection } from "../rpc/connection";
import {
  assertJsonValue,
  type JsonValue,
  type RpcNotificationListener,
  type RpcRequestHandler,
} from "../rpc/types";
import type {
  ClientInfo,
  InitializeCapabilities,
  InitializeParams,
  InitializeResponse,
  ThreadArchiveParams,
  ThreadArchiveResponse,
  ThreadListParams,
  ThreadListResponse,
  ThreadReadParams,
  ThreadReadResponse,
  ThreadResumeParams,
  ThreadResumeResponse,
  ThreadStartParams,
  ThreadStartResponse,
  ThreadTurnsListParams,
  ThreadTurnsListResponse,
  ThreadUnarchiveParams,
  ThreadUnarchiveResponse,
  TurnInterruptParams,
  TurnInterruptResponse,
  TurnStartParams,
  TurnStartResponse,
} from "./types";

/**
 * Codex App Server client の設定。
 */
export type CodexAppServerClientOptions = {
  /** initialize request でサーバーへ渡す client 情報。 */
  clientInfo: ClientInfo;
  /** initialize request で宣言する任意の capability。 */
  capabilities?: InitializeCapabilities | null;
};

/**
 * Codex App Server 向けの薄い高水準 client。
 *
 * `JsonRpcConnection` の汎用 request / notification API の上に、
 * initialize lifecycle とよく使う Codex method の typed wrapper を提供する。
 */
export class CodexAppServerClient {
  /**
   * @param connection - Codex App Server と通信する JSON-RPC connection。
   * @param options - initialize に使う client 情報と capability。
   */
  constructor(
    private readonly connection: JsonRpcConnection,
    private readonly options: CodexAppServerClientOptions,
  ) {}

  /**
   * connection を開始し、Codex App Server の initialize handshake を実行する。
   *
   * @returns initialize response。
   */
  async start(): Promise<InitializeResponse> {
    await this.connection.start();
    return this.initialize();
  }

  /**
   * connection を停止する。
   */
  async stop(): Promise<void> {
    await this.connection.stop();
  }

  /**
   * `initialize` request を送り、続けて `initialized` notification を送る。
   *
   * @returns initialize response。
   */
  async initialize(): Promise<InitializeResponse> {
    const params: InitializeParams = {
      clientInfo: this.options.clientInfo,
      capabilities: this.options.capabilities ?? null,
    };

    const result = await this.connection.request<InitializeResponse>(
      "initialize",
      asJsonValue(params),
    );

    await this.connection.notify("initialized", {});

    return result;
  }

  /**
   * Codex App Server へ任意の request を送る。
   *
   * @template TResult - 期待する result の型。
   * @param method - RPC method 名。
   * @param params - request params。
   * @param options - request timeout 設定。
   * @returns response result。
   */
  async request<TResult = JsonValue>(
    method: string,
    params?: JsonValue,
    options?: {
      timeoutMs?: number;
    },
  ): Promise<TResult> {
    return this.connection.request<TResult>(method, params, options);
  }

  /**
   * Codex App Server へ任意の notification を送る。
   *
   * @param method - notification method 名。
   * @param params - notification params。
   */
  async notify(method: string, params?: JsonValue): Promise<void> {
    await this.connection.notify(method, params);
  }

  /**
   * `thread/start` request を送る typed wrapper。
   *
   * @param params - thread start params。
   * @returns thread start response。
   */
  async startThread(params: ThreadStartParams): Promise<ThreadStartResponse> {
    return this.connection.request<ThreadStartResponse>(
      "thread/start",
      asJsonValue(params),
    );
  }

  /**
   * `thread/list` request を送る typed wrapper。
   *
   * @param params - thread 一覧のページングや絞り込み条件。
   * @returns thread summary のページ。
   * @throws JSON-RPC request が失敗した場合。
   */
  async listThreads(
    params: ThreadListParams = {},
  ): Promise<ThreadListResponse> {
    return this.connection.request<ThreadListResponse>(
      "thread/list",
      asJsonValue(params),
    );
  }

  /**
   * `thread/read` request を送る typed wrapper。
   *
   * @param params - 読み取る thread ID と turns を含めるかどうか。
   * @returns 保存済み thread の読み取り結果。
   * @throws JSON-RPC request が失敗した場合。
   */
  async readThread(params: ThreadReadParams): Promise<ThreadReadResponse> {
    return this.connection.request<ThreadReadResponse>(
      "thread/read",
      asJsonValue(params),
    );
  }

  /**
   * `thread/resume` request を送る typed wrapper。
   *
   * @param params - 再開する thread ID と runtime option。
   * @returns resume 後の thread 情報。
   * @throws JSON-RPC request が失敗した場合。
   */
  async resumeThread(
    params: ThreadResumeParams,
  ): Promise<ThreadResumeResponse> {
    return this.connection.request<ThreadResumeResponse>(
      "thread/resume",
      asJsonValue(params),
    );
  }

  /**
   * `thread/turns/list` request を送る typed wrapper。
   *
   * @param params - turn 履歴の対象 thread ID とページング条件。
   * @returns 保存済み turn 履歴のページ。
   * @throws JSON-RPC request が失敗した場合。
   */
  async listThreadTurns(
    params: ThreadTurnsListParams,
  ): Promise<ThreadTurnsListResponse> {
    return this.connection.request<ThreadTurnsListResponse>(
      "thread/turns/list",
      asJsonValue(params),
    );
  }

  /**
   * `thread/archive` request を送る typed wrapper。
   *
   * @param params - archive する thread ID。
   * @returns archive request の result。
   * @throws JSON-RPC request が失敗した場合。
   */
  async archiveThread(
    params: ThreadArchiveParams,
  ): Promise<ThreadArchiveResponse> {
    return this.connection.request<ThreadArchiveResponse>(
      "thread/archive",
      asJsonValue(params),
    );
  }

  /**
   * `thread/unarchive` request を送る typed wrapper。
   *
   * @param params - unarchive する thread ID。
   * @returns unarchive request の result。
   * @throws JSON-RPC request が失敗した場合。
   */
  async unarchiveThread(
    params: ThreadUnarchiveParams,
  ): Promise<ThreadUnarchiveResponse> {
    return this.connection.request<ThreadUnarchiveResponse>(
      "thread/unarchive",
      asJsonValue(params),
    );
  }

  /**
   * `turn/start` request を送る typed wrapper。
   *
   * @param params - turn start params。
   * @returns turn start response。
   */
  async startTurn(params: TurnStartParams): Promise<TurnStartResponse> {
    return this.connection.request<TurnStartResponse>(
      "turn/start",
      asJsonValue(params),
    );
  }

  /**
   * `turn/interrupt` request を送る typed wrapper。
   *
   * @param params - 中断対象の thread ID と turn ID。
   * @returns Codex App Server が返す空 object result。
   * @throws JSON-RPC request が失敗した場合。
   */
  async interruptTurn(
    params: TurnInterruptParams,
  ): Promise<TurnInterruptResponse> {
    return this.connection.request<TurnInterruptResponse>(
      "turn/interrupt",
      asJsonValue(params),
    );
  }

  /**
   * Codex App Server から届く notification を購読する。
   *
   * @param method - notification method 名。
   * @param listener - params と method を受け取る関数。
   * @returns 登録解除関数。
   */
  onNotification(
    method: string,
    listener: RpcNotificationListener,
  ): () => void {
    return this.connection.onNotification(method, listener);
  }

  /**
   * Codex App Server から届く request の handler を登録する。
   *
   * approval request など、client 側から response が必要な method に使う。
   *
   * @param method - request method 名。
   * @param handler - response result を返す handler。
   * @returns 登録解除関数。
   */
  onRequest(method: string, handler: RpcRequestHandler): () => void {
    return this.connection.onRequest(method, handler);
  }
}

/**
 * 生成 schema を使わない最小型を、送信前に JSON 値として検証する。
 */
const asJsonValue = (value: unknown): JsonValue => {
  assertJsonValue(value);
  return value;
};
