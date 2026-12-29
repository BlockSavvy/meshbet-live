export interface TriviaQuestion {
  id: string;
  prompt: string;
  choices: string[];
  answer: string;
}

export const TRIVIA_BANK: TriviaQuestion[] = [
  {
    id: 't1',
    prompt: 'How many players from one team are on the field at once in a standard soccer match?',
    choices: ['9', '10', '11', '12'],
    answer: '11',
  },
  {
    id: 't2',
    prompt: 'In baseball, how many strikes make an out if the ball is not put in play?',
    choices: ['2', '3', '4', '5'],
    answer: '3',
  },
  {
    id: 't3',
    prompt: 'A basketball shot made from beyond the arc is worth how many points?',
    choices: ['1', '2', '3', '4'],
    answer: '3',
  },
  {
    id: 't4',
    prompt: 'How many holes are played in a standard round of golf?',
    choices: ['9', '12', '18', '21'],
    answer: '18',
  },
  {
    id: 't5',
    prompt: 'In tennis, what is the score called when both players have three points?',
    choices: ['Advantage', 'Deuce', 'Love', 'Break'],
    answer: 'Deuce',
  },
  {
    id: 't6',
    prompt: 'How many periods are in a regulation ice hockey game?',
    choices: ['2', '3', '4', '5'],
    answer: '3',
  },
  {
    id: 't7',
    prompt: 'In American football, how many points is a touchdown worth before the extra try?',
    choices: ['3', '6', '7', '8'],
    answer: '6',
  },
  {
    id: 't8',
    prompt: 'A perfect score in a single frame of ten-pin bowling is how many pins?',
    choices: ['10', '20', '30', '300'],
    answer: '30',
  },
  {
    id: 't9',
    prompt: 'How many rings are on the Olympic symbol?',
    choices: ['4', '5', '6', '7'],
    answer: '5',
  },
  {
    id: 't10',
    prompt: 'In volleyball, how many touches may a team use before sending the ball over?',
    choices: ['2', '3', '4', '5'],
    answer: '3',
  },
  {
    id: 't11',
    prompt: 'What color flag does a soccer referee show for a caution?',
    choices: ['Blue', 'Green', 'Yellow', 'White'],
    answer: 'Yellow',
  },
  {
    id: 't12',
    prompt: 'How many minutes are in one quarter of a regulation NBA game?',
    choices: ['8', '10', '12', '15'],
    answer: '12',
  },
];

export function triviaRound(count: number = 5): TriviaQuestion[] {
  return TRIVIA_BANK.slice(0, count);
}
