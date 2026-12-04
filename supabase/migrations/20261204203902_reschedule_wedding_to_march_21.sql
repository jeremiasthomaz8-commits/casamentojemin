update public.wedding_settings
set wedding_date = date '2027-03-21',
    ceremony_time = time '09:00',
    venue_address = 'R. do Retiro, 2235 – Vila das Hortências, Jundiaí – SP, 13209-355',
    maps_url = 'https://www.google.com/maps/search/?api=1&query=Ga%C3%BAcho%20Grill%20e%20Pizza%2C%20R.%20do%20Retiro%2C%202235%2C%20Vila%20das%20Hort%C3%AAncias%2C%20Jundia%C3%AD%20-%20SP%2C%2013209-355',
    additional_information = 'Cada convidado é responsável pelo pagamento da própria refeição. O valor é de R$ 80,00 por pessoa e está sujeito a alteração. Crianças de 5 a 12 anos têm 60% de desconto.',
    updated_at = now()
where id = 1 and wedding_date = date '2027-03-20';
