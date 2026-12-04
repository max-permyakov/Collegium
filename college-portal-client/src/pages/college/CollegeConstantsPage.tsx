import { Link } from 'react-router-dom';
import { Card, CardContent } from '../../components/ui/Card';

interface PhysicalConstant {
  value: string;
  name: string;
  symbol: string;
}

const constants: PhysicalConstant[] = [
  { symbol: 'c', name: 'Скорость света в вакууме', value: '299 792 458 м/с' },
  { symbol: 'G', name: 'Гравитационная постоянная', value: '6,67430·10⁻¹¹ м³/(кг·с²)' },
  { symbol: 'h', name: 'Постоянная Планка', value: '6,62607015·10⁻³⁴ Дж·с' },
  { symbol: 'e', name: 'Элементарный заряд', value: '1,602176634·10⁻¹⁹ Кл' },
  { symbol: 'k', name: 'Постоянная Больцмана', value: '1,380649·10⁻²³ Дж/К' },
  { symbol: 'Nᴀ', name: 'Постоянная Авогадро', value: '6,02214076·10²³ моль⁻¹' },
  { symbol: 'R', name: 'Универсальная газовая постоянная', value: '8,314462618 Дж/(моль·К)' },
  { symbol: 'mₑ', name: 'Масса электрона', value: '9,1093837015·10⁻³¹ кг' },
  { symbol: 'mₚ', name: 'Масса протона', value: '1,67262192369·10⁻²⁷ кг' },
  { symbol: 'ε₀', name: 'Электрическая постоянная', value: '8,8541878128·10⁻¹² Ф/м' },
  { symbol: 'μ₀', name: 'Магнитная постоянная', value: '1,25663706212·10⁻⁶ Гн/м' },
  { symbol: 'g', name: 'Стандартное ускорение свободного падения', value: '9,80665 м/с²' },
  { symbol: 'σ', name: 'Постоянная Стефана–Больцмана', value: '5,670374419·10⁻⁸ Вт/(м²·К⁴)' },
  { symbol: 'Шг', name: 'Величина в 1 ауру Николая Николаевича', value: '1 Шг' },
];

export function CollegeConstantsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-dark-text">Постоянные физические величины</h1>
          <p className="text-dark-textMuted">Справочник фундаментальных констант</p>
        </div>
        <Link to="/college-info" className="btn btn-secondary px-4 py-2">
          Назад к колледжу
        </Link>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-6">
          <h2 className="text-lg font-semibold text-dark-text mb-4">Фундаментальные константы</h2>
          <ol className="space-y-2">
            {constants.map((constant, index) => (
              <li key={constant.symbol} className="text-sm text-dark-text">
                <span className="text-dark-textMuted">{index + 1}.</span>{' '}
                <span className="font-mono font-semibold text-primary-400">{constant.symbol}</span>
                {' — '}
                {constant.name}
                {' — '}
                <span className="font-medium">{constant.value}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
