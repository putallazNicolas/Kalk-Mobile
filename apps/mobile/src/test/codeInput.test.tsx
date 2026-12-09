import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { CodeInput } from '../components/account/CodeInput';

jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn(async () => '') }));

function Harness({ onComplete }: { onComplete: (code: string) => void }) {
  const [code, setCode] = useState('');
  return <CodeInput value={code} onChange={setCode} onComplete={onComplete} />;
}

describe('CodeInput', () => {
  it('sends itself on the sixth digit, once', async () => {
    const onComplete = jest.fn();
    await render(<Harness onComplete={onComplete} />);
    const field = screen.getByLabelText('Código de 6 números');
    await fireEvent.changeText(field, '4829');
    await fireEvent.changeText(field, '48291');
    expect(onComplete).not.toHaveBeenCalled();
    await fireEvent.changeText(field, '482913');
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('takes a pasted code with spaces and sends it', async () => {
    const onComplete = jest.fn();
    await render(<Harness onComplete={onComplete} />);
    await fireEvent.changeText(screen.getByLabelText('Código de 6 números'), '482 913');
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('drops anything that is not a digit', async () => {
    const onComplete = jest.fn();
    await render(<Harness onComplete={onComplete} />);
    await fireEvent.changeText(screen.getByLabelText('Código de 6 números'), 'ab12');
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Código de 6 números').props.value).toBe('12');
  });
});
