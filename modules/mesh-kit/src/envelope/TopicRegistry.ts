import type { MeshEnvelope } from './MeshEnvelope';
import type { MeshReceivedMessage, MeshUnsubscribe } from '../types';

export interface TopicDelivery<T = unknown> {
  envelope: MeshEnvelope<T>;
  transport: MeshReceivedMessage;
}

export type TopicHandler<T = unknown> = (delivery: TopicDelivery<T>) => void | Promise<void>;

export class TopicRegistry {
  private readonly handlers = new Map<string, Set<TopicHandler>>();
  private readonly prefixHandlers = new Map<string, Set<TopicHandler>>();

  register(topic: string, handler: TopicHandler): MeshUnsubscribe {
    const bucket = this.handlers.get(topic) ?? new Set<TopicHandler>();
    bucket.add(handler);
    this.handlers.set(topic, bucket);
    return () => {
      bucket.delete(handler);
    };
  }

  registerPrefix(prefix: string, handler: TopicHandler): MeshUnsubscribe {
    const bucket = this.prefixHandlers.get(prefix) ?? new Set<TopicHandler>();
    bucket.add(handler);
    this.prefixHandlers.set(prefix, bucket);
    return () => {
      bucket.delete(handler);
    };
  }

  async dispatch(delivery: TopicDelivery): Promise<boolean> {
    const exact = this.handlers.get(delivery.envelope.topic);
    const matched: TopicHandler[] = exact ? [...exact] : [];

    for (const [prefix, handlers] of this.prefixHandlers) {
      if (delivery.envelope.topic.startsWith(prefix)) {
        matched.push(...handlers);
      }
    }

    if (matched.length === 0) {
      return false;
    }

    for (const handler of matched) {
      await handler(delivery);
    }
    return true;
  }

  clear(): void {
    this.handlers.clear();
    this.prefixHandlers.clear();
  }
}
