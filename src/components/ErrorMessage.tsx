import { AlertCircle } from 'lucide-react';

interface ErrorMessageProps {
  message: string;
}

export function ErrorMessage({ message }: ErrorMessageProps) {
  return (
    <div className="mt-6 animate-fadeIn">
      <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 flex items-start space-x-3">
        <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-red-400 text-sm font-medium">{message}</p>
        </div>
      </div>
    </div>
  );
}
