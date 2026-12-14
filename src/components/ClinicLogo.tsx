export function ClinicLogo({
  variant = 'light',
  className = '',
}: {
  variant?: 'light' | 'dark';
  className?: string;
}) {
  const imgElement = (
    <img
      src="/assets/aistudio/logo-stacked_af728ba0.png"
      alt="Cosmopolitan Internal Medicine Speciality Clinic"
      width={1996}
      height={708}
      referrerPolicy="no-referrer"
      className={className || 'h-11 w-auto object-contain'}
    />
  );

  if (variant === 'dark') {
    return (
      <span className="inline-flex items-center bg-white rounded-xl px-3 py-1.5">
        {imgElement}
      </span>
    );
  }

  return imgElement;
}
