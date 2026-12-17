import { PagePlaceholder } from '../components/layout/PagePlaceholder';

export function ChatbotPage() {
  return (
    <PagePlaceholder
      title="AI Chatbot"
      description="Ask questions grounded strictly in your business's approved knowledge records with source record citations."
      endpoints={['POST /chat/ask']}
    />
  );
}
